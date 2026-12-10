import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getAirlineIdentity } from "./lib/airlines.js";
import { formatRoute, formatRouteDetail, getRouteForAircraft } from "./lib/routeResolver.js";
import { getAircraftIconLabel, getAircraftIconPath } from "./lib/aircraftIcons.js";
import "./styles.css";
import "./display/display.css";
import DisplayPicker from "./display/DisplayPicker.jsx";
import { DISPLAY_MODES, modeLabel } from "./display/shared.jsx";
import {
  exitFullscreen,
  fullscreenSupported,
  isFullscreen,
  requestFullscreen,
  useIdle,
  usePrefersReducedMotion,
  useWakeLock,
} from "./display/hooks.js";

const RadarMap = lazy(() => import("./RadarMap.jsx"));
const DisplayStage = lazy(() => import("./display/DisplayStage.jsx"));

const DEFAULT_CENTER = {
  label: "PDX",
  lat: 45.5898,
  lon: -122.5951,
};

const DEFAULT_RADIUS_NM = 120;
const REFRESH_MS = 15_000;
const ROTATION_MS = 8_000;
const LIVE_ATC_PDX_URL = "https://www.liveatc.net/search/?icao=kpdx";
const LIVE_ATC_HOME_URL = "https://www.liveatc.net/";
const HIDE_GROUND_STORAGE_KEY = "flightop.hideGroundAircraft";
const MONITOR_AREA_STORAGE_KEY = "flightop.monitorArea";
const FOLLOW_TARGET_STORAGE_KEY = "flightop.followTarget";
const DISPLAY_MODE_STORAGE_KEY = "flightop.displayMode";
const DISPLAY_PREFS_STORAGE_KEY = "flightop.displayPrefs";

function loadDisplayMode() {
  try {
    const saved = window.localStorage.getItem(DISPLAY_MODE_STORAGE_KEY);
    return DISPLAY_MODES.some((mode) => mode.id === saved) ? saved : "classic";
  } catch {
    return "classic";
  }
}

function loadDisplayPrefs() {
  const defaults = { cycleViews: false, cycleSeconds: 60, motion: "system" };
  try {
    const saved = JSON.parse(window.localStorage.getItem(DISPLAY_PREFS_STORAGE_KEY) || "{}");
    return {
      cycleViews: saved.cycleViews === true,
      cycleSeconds: [30, 60, 120, 300].includes(saved.cycleSeconds) ? saved.cycleSeconds : defaults.cycleSeconds,
      motion: ["system", "reduced", "full"].includes(saved.motion) ? saved.motion : defaults.motion,
    };
  } catch {
    return defaults;
  }
}

const RADIUS_OPTIONS = [20, 40, 80, 120, 180, 250];

const DEFAULT_AREA = {
  id: "pdx",
  type: "circle",
  label: "PDX AREA",
  shortLabel: "PDX",
  center: DEFAULT_CENTER,
  radiusNm: DEFAULT_RADIUS_NM,
  fetchRadiusNm: DEFAULT_RADIUS_NM,
  bounds: null,
  source: "default",
};

const SCAN_MODES = [
  { value: "nearest", label: "Closest / overhead" },
  { value: "lowest", label: "Lowest altitude" },
  { value: "fastest", label: "Fastest" },
  { value: "airliners", label: "Airliners + cargo" },
  { value: "ga", label: "GA / small planes" },
  { value: "helicopters", label: "Helicopters" },
  { value: "business", label: "Business jets" },
];

const TRIP_TRACKERS = [
  {
    id: "donna-europe-flight",
    name: "Donna Europe Flight",
    callsigns: [],
    registrations: [],
  },
];

const ATC_CANDIDATES = {
  tower: {
    facility: "PDX Tower",
    frequencies: ["118.700", "123.775"],
  },
  approach: {
    facility: "Portland Approach / Departure",
    frequencies: ["118.100", "124.350", "126.900", "127.850"],
  },
  seattle: {
    facility: "Seattle Center (PDX area)",
    frequencies: ["128.300", "124.200", "128.150", "125.800", "126.600", "119.650"],
  },
  oakland: {
    facility: "Oakland Center (southbound handoff candidate)",
    frequencies: ["sector varies"],
  },
};

const DIRECTION_WORDS = [
  "north",
  "north-northeast",
  "northeast",
  "east-northeast",
  "east",
  "east-southeast",
  "southeast",
  "south-southeast",
  "south",
  "south-southwest",
  "southwest",
  "west-southwest",
  "west",
  "west-northwest",
  "northwest",
  "north-northwest",
];

const DIRECTION_SHORT = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
];

function cleanText(value) {
  if (value == null) return "";
  return String(value).trim();
}

function titleCase(value) {
  const text = cleanText(value);
  if (!text) return "";
  if (text !== text.toUpperCase()) return text;
  return text
    .toLowerCase()
    .replace(/\b([a-z])/g, (match) => match.toUpperCase())
    .replace(/\bAtc\b/g, "ATC")
    .replace(/\bPdx\b/g, "PDX");
}

function cleanOperator(value) {
  const text = cleanText(value);
  if (!text || /^(cancelled|not assigned|cancelled\s*\/\s*not assigned|unknown|n\/?a)$/i.test(text)) {
    return "";
  }
  return titleCase(text);
}

function firstFinite(values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function normalizeLon(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_CENTER.lon;
  return ((((number + 180) % 360) + 360) % 360) - 180;
}

function normalizeCenter(center = DEFAULT_CENTER) {
  return {
    lat: clampNumber(center.lat, -90, 90, DEFAULT_CENTER.lat),
    lon: normalizeLon(center.lon),
  };
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians) {
  return (radians * 180) / Math.PI;
}

function distanceNm(from, to) {
  if (!Number.isFinite(to.lat) || !Number.isFinite(to.lon)) return null;
  const earthRadiusNm = 3440.065;
  const dLat = toRadians(to.lat - from.lat);
  const dLon = toRadians(to.lon - from.lon);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusNm * c;
}

function bearingDegrees(from, to) {
  if (!Number.isFinite(to.lat) || !Number.isFinite(to.lon)) return null;
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLon = toRadians(to.lon - from.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

function directionIndex(degrees) {
  const number = Number(degrees);
  if (!Number.isFinite(number)) return null;
  return Math.round((((number % 360) + 360) % 360) / 22.5) % 16;
}

function directionWord(degrees) {
  const index = directionIndex(degrees);
  return index == null ? "" : DIRECTION_WORDS[index];
}

function directionShort(degrees) {
  const index = directionIndex(degrees);
  return index == null ? "" : DIRECTION_SHORT[index];
}

function normalizeBounds(bounds) {
  const north = clampNumber(bounds?.north, -90, 90, DEFAULT_CENTER.lat);
  const south = clampNumber(bounds?.south, -90, 90, DEFAULT_CENTER.lat);
  const east = normalizeLon(bounds?.east);
  const west = normalizeLon(bounds?.west);

  return {
    north: Math.max(north, south),
    south: Math.min(north, south),
    east: Math.max(east, west),
    west: Math.min(east, west),
  };
}

function boundsFromCorners(first, second) {
  return normalizeBounds({
    north: Math.max(first.lat, second.lat),
    south: Math.min(first.lat, second.lat),
    east: Math.max(first.lon, second.lon),
    west: Math.min(first.lon, second.lon),
  });
}

function centerFromBounds(bounds) {
  const normalized = normalizeBounds(bounds);
  return {
    lat: (normalized.north + normalized.south) / 2,
    lon: (normalized.east + normalized.west) / 2,
  };
}

function radiusForBounds(bounds) {
  const normalized = normalizeBounds(bounds);
  const center = centerFromBounds(normalized);
  const corners = [
    { lat: normalized.north, lon: normalized.west },
    { lat: normalized.north, lon: normalized.east },
    { lat: normalized.south, lon: normalized.west },
    { lat: normalized.south, lon: normalized.east },
  ];
  const radius = Math.max(...corners.map((corner) => distanceNm(center, corner) || 0));
  return clampNumber(Math.ceil(radius + 5), 1, 250, DEFAULT_RADIUS_NM);
}

function normalizePolygon(points) {
  if (!Array.isArray(points)) return [];
  return points
    .map((point) => ({
      lat: clampNumber(point?.lat, -90, 90, NaN),
      lon: normalizeLon(point?.lon ?? point?.lng),
    }))
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lon));
}

function boundsForPolygon(points) {
  const normalized = normalizePolygon(points);
  if (!normalized.length) return null;
  return normalizeBounds({
    north: Math.max(...normalized.map((point) => point.lat)),
    south: Math.min(...normalized.map((point) => point.lat)),
    east: Math.max(...normalized.map((point) => point.lon)),
    west: Math.min(...normalized.map((point) => point.lon)),
  });
}

function makeCircleArea(center, radiusNm = DEFAULT_RADIUS_NM, label = "CUSTOM AREA", source = "custom") {
  const normalizedCenter = normalizeCenter(center);
  const normalizedRadius = clampNumber(radiusNm, 1, 250, DEFAULT_RADIUS_NM);

  return {
    id: source === "default" ? "pdx" : `${source}-${Math.round(normalizedCenter.lat * 1000)}-${Math.round(normalizedCenter.lon * 1000)}`,
    type: "circle",
    label,
    shortLabel: label.replace(/\s+AREA$/i, ""),
    center: normalizedCenter,
    radiusNm: normalizedRadius,
    fetchRadiusNm: normalizedRadius,
    bounds: null,
    source,
  };
}

function makeRectangleArea(bounds, label = "DRAWN AREA", source = "drawn") {
  const normalizedBounds = normalizeBounds(bounds);
  const center = centerFromBounds(normalizedBounds);
  const fetchRadiusNm = radiusForBounds(normalizedBounds);

  return {
    id: `${source}-${Math.round(center.lat * 1000)}-${Math.round(center.lon * 1000)}`,
    type: "rectangle",
    label,
    shortLabel: label.replace(/\s+AREA$/i, ""),
    center,
    radiusNm: fetchRadiusNm,
    fetchRadiusNm,
    bounds: normalizedBounds,
    source,
  };
}

function makePolygonArea(points, label = "DRAWN AREA", source = "drawn") {
  const normalizedPoints = normalizePolygon(points);
  const bounds = boundsForPolygon(normalizedPoints);
  if (normalizedPoints.length < 3 || !bounds) return DEFAULT_AREA;
  const center = centerFromBounds(bounds);
  const fetchRadiusNm = radiusForBounds(bounds);

  return {
    id: `${source}-${Math.round(center.lat * 1000)}-${Math.round(center.lon * 1000)}`,
    type: "polygon",
    label,
    shortLabel: label.replace(/\s+AREA$/i, ""),
    center,
    radiusNm: fetchRadiusNm,
    fetchRadiusNm,
    bounds,
    points: normalizedPoints,
    source,
  };
}

function sanitizeMonitorArea(area) {
  if (!area || typeof area !== "object") return DEFAULT_AREA;
  if (area.type === "polygon" && area.points) {
    return makePolygonArea(area.points, cleanText(area.label) || "DRAWN AREA", area.source || "drawn");
  }
  if (area.type === "rectangle" && area.bounds) {
    return makeRectangleArea(area.bounds, cleanText(area.label) || "DRAWN AREA", area.source || "drawn");
  }

  return makeCircleArea(
    area.center || DEFAULT_CENTER,
    area.radiusNm || area.fetchRadiusNm || DEFAULT_RADIUS_NM,
    cleanText(area.label) || "CUSTOM AREA",
    area.source || "custom"
  );
}

function loadMonitorArea() {
  try {
    const saved = window.localStorage.getItem(MONITOR_AREA_STORAGE_KEY);
    return saved ? sanitizeMonitorArea(JSON.parse(saved)) : DEFAULT_AREA;
  } catch {
    return DEFAULT_AREA;
  }
}

function areaContainsAircraft(area, plane) {
  if (!plane || !Number.isFinite(plane.lat) || !Number.isFinite(plane.lon)) return false;

  if (area.type === "rectangle" && area.bounds) {
    const bounds = normalizeBounds(area.bounds);
    return (
      plane.lat >= bounds.south &&
      plane.lat <= bounds.north &&
      plane.lon >= bounds.west &&
      plane.lon <= bounds.east
    );
  }


  if (area.type === "polygon" && area.points?.length >= 3) {
    const points = normalizePolygon(area.points);
    let inside = false;
    for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
      const currentPoint = points[index];
      const previousPoint = points[previous];
      const crosses =
        (currentPoint.lat > plane.lat) !== (previousPoint.lat > plane.lat) &&
        plane.lon <
          ((previousPoint.lon - currentPoint.lon) * (plane.lat - currentPoint.lat)) /
            (previousPoint.lat - currentPoint.lat) +
            currentPoint.lon;
      if (crosses) inside = !inside;
    }
    return inside;
  }

  const distance = distanceNm(area.center, { lat: plane.lat, lon: plane.lon });
  return Number.isFinite(distance) && distance <= area.radiusNm;
}

function areaSummary(area) {
  if (area.type === "polygon") {
    return `${area.label} · traced boundary · ${Math.round(area.fetchRadiusNm)} NM fetch`;
  }
  if (area.type === "rectangle") {
    return `${area.label} · rectangle · ${Math.round(area.fetchRadiusNm)} NM fetch`;
  }
  return `${area.label} · ${Math.round(area.radiusNm)} NM radius`;
}

function normalizeAltitude(value) {
  if (value === "ground") return "ground";
  return firstFinite([value]);
}

function sourceMarksGround(plane) {
  const values = [
    plane.altitude,
    plane.alt_baro,
    plane.ground,
    plane.onGround,
    plane.on_ground,
    plane.airground,
    plane.airGround,
    plane.gnd,
  ];

  return values.some((value) => {
    if (value === true) return true;
    const text = cleanText(value).toLowerCase();
    return ["ground", "gnd", "on_ground", "onground", "surface"].includes(text);
  });
}

function isGroundAircraft(plane) {
  return Boolean(plane?.isOnGround || plane?.altitude === "ground");
}

function normalizeAircraft(plane, monitorArea = DEFAULT_AREA) {
  const lat = firstFinite([plane.lat, plane.latitude]);
  const lon = firstFinite([plane.lon, plane.lng, plane.longitude]);
  const fallbackDistance = distanceNm(monitorArea.center, { lat, lon });
  const fallbackBearing = bearingDegrees(monitorArea.center, { lat, lon });
  const distance = firstFinite([plane.distanceNm, plane.dst, fallbackDistance]);
  const bearing = firstFinite([plane.dir, plane.bearing, fallbackBearing]);
  const isOnGround = sourceMarksGround(plane);
  const altitude = isOnGround
    ? "ground"
    : normalizeAltitude(plane.altitude ?? plane.alt_baro ?? plane.alt_geom);
  const route = getRouteForAircraft(plane);
  const operator = cleanOperator(plane.operator || plane.ownOp);
  const airlineIdentity = getAirlineIdentity({
    callsign: plane.flight || plane.callsign,
    operator,
    description: plane.description || plane.desc,
    typeCode: plane.typeCode || plane.t,
  });

  return {
    raw: plane,
    id: cleanText(plane.hex || plane.icao || plane.flight || `${lat}-${lon}`),
    hex: cleanText(plane.hex || plane.icao),
    callsign: cleanText(plane.flight || plane.callsign),
    registration: cleanText(plane.registration || plane.r || plane.reg),
    typeCode: cleanText(plane.typeCode || plane.t),
    description: titleCase(plane.description || plane.desc),
    operator: airlineIdentity.type === "unknown" ? operator : airlineIdentity.displayName,
    category: cleanText(plane.category),
    squawk: cleanText(plane.squawk),
    emergency: cleanText(plane.emergency) && cleanText(plane.emergency) !== "none",
    alert: Boolean(plane.alert),
    lat,
    lon,
    altitude,
    isOnGround: isOnGround || altitude === "ground",
    groundSpeed: firstFinite([plane.groundSpeed, plane.gs, plane.speed]),
    track: firstFinite([plane.track, plane.heading, plane.nav_heading]),
    verticalRate: firstFinite([plane.verticalRate, plane.baro_rate, plane.geom_rate]),
    seen: firstFinite([plane.seenPos, plane.seen_pos, plane.seen]),
    distanceNm: distance,
    bearingFromCenter: bearing,
    areaLabel: monitorArea.shortLabel || monitorArea.label || DEFAULT_CENTER.label,
    origin: route.origin,
    destination: route.destination,
    originName: route.originName,
    destinationName: route.destinationName,
    routeSource: route.routeSource,
    routeConfidence: route.routeConfidence,
  };
}

function formatAlt(altitude) {
  if (altitude == null) return "n/a";
  if (altitude === "ground") return "GROUND";
  return `${Math.round(Number(altitude)).toLocaleString()} ft`;
}

function numericAltitude(plane) {
  if (plane.altitude === "ground") return 0;
  const altitude = Number(plane.altitude);
  return Number.isFinite(altitude) ? altitude : null;
}

function formatSpeed(speed) {
  const number = Number(speed);
  if (!Number.isFinite(number)) return "n/a";
  return `${Math.round(number)} kt`;
}

function formatRate(rate) {
  const number = Number(rate);
  if (!Number.isFinite(number)) return "n/a";
  const sign = number > 0 ? "+" : "";
  return `${sign}${Math.round(number)} fpm`;
}

function formatHeading(heading) {
  const number = Number(heading);
  if (!Number.isFinite(number)) return "n/a";
  return `${Math.round(number)}° ${directionShort(number)}`;
}

function ageText(seconds) {
  const number = Number(seconds);
  if (!Number.isFinite(number)) return "fresh-ish";
  if (number < 1) return "now";
  return `${Math.round(number)}s ago`;
}

function aircraftLabel(plane) {
  return plane.callsign || plane.registration || plane.hex || "UNKNOWN";
}

function aircraftTypeLabel(plane) {
  return plane.description || plane.typeCode || "Aircraft type unavailable";
}

function movementState(plane) {
  if (!plane) return "Unknown";
  if (plane.altitude === "ground") return "Ground";
  const rate = Number(plane.verticalRate);
  if (!Number.isFinite(rate)) return "Level";
  if (rate > 250) return "Climbing";
  if (rate < -250) return "Descending";
  return "Level";
}

function locationText(plane) {
  if (!plane) return "No aircraft selected";
  const distance = Number(plane.distanceNm);
  const bearing = Number(plane.bearingFromCenter);
  const label = plane.areaLabel || DEFAULT_CENTER.label;
  if (!Number.isFinite(distance) || !Number.isFinite(bearing)) {
    return `Position near ${label} unavailable`;
  }
  if (distance < 1) return `Over ${label}`;
  return `${Math.round(distance)} NM ${directionWord(bearing)} of ${label}`;
}

function angleDifference(first, second) {
  const difference = Math.abs((((first - second) % 360) + 540) % 360 - 180);
  return Number.isFinite(difference) ? difference : null;
}

function routeCandidateFitsAircraft(route, aircraft) {
  if (!route?.originPosition || !route?.destinationPosition || !aircraft) return true;
  const position = { lat: aircraft.lat, lon: aircraft.lon };
  if (!Number.isFinite(position.lat) || !Number.isFinite(position.lon)) return true;

  const routeLength = distanceNm(route.originPosition, route.destinationPosition);
  const fromOrigin = distanceNm(route.originPosition, position);
  const toDestination = distanceNm(position, route.destinationPosition);
  if (![routeLength, fromOrigin, toDestination].every(Number.isFinite) || routeLength < 10) return true;

  // A real flight can deviate around weather and airspace, but it should not be
  // dramatically farther than the complete airport-to-airport journey.
  if (fromOrigin + toDestination > routeLength * 1.55 + 120) return false;

  const track = Number(aircraft.track);
  if (Number.isFinite(track) && toDestination > 35) {
    const towardDestination = bearingDegrees(position, route.destinationPosition);
    const difference = angleDifference(track, towardDestination);
    if (difference != null && difference > 105) return false;
  }
  return true;
}

function isAirlinerOrCargo(plane) {
  const blob = [
    plane.callsign,
    plane.operator,
    plane.description,
    plane.typeCode,
    plane.category,
  ]
    .join(" ")
    .toUpperCase();
  return (
    /\b(AAL|ASA|DAL|FDX|FFT|GTI|HAL|JBU|QXE|SWA|UAL|UPS|WJA)\b/.test(blob) ||
    /(AIRLINES|AIRWAYS|CARGO|FEDEX|UPS|ATLAS|SOUTHWEST|ALASKA|DELTA|UNITED|AMERICAN|JETBLUE|HAWAIIAN)/.test(blob) ||
    /(AIRBUS|BOEING|EMBRAER|BOMBARDIER|CANADAIR)/.test(blob) ||
    ["A3", "A4", "A5"].includes(plane.category)
  );
}

function isHelicopter(plane) {
  const blob = [plane.description, plane.typeCode, plane.category].join(" ").toUpperCase();
  return (
    plane.category === "A7" ||
    /HELICOPTER|ROTORCRAFT|ROTOR/.test(blob) ||
    /\b(AS50|AS55|B06|B407|EC20|EC30|EC35|H60|R22|R44|R66|S76)\b/.test(blob)
  );
}

function isBusinessJet(plane) {
  const blob = [plane.description, plane.typeCode, plane.operator].join(" ").toUpperCase();
  return /(CITATION|LEARJET|GULFSTREAM|FALCON|GLOBAL|CHALLENGER|PHENOM|HAWKER|BOMBARDIER)/.test(blob) ||
    /\b(C25|C5[256]|C6[58]|C7[056]|CL3|CL6|E5[05]P|F2TH|GLF|LJ|PRM1|BE40)\b/.test(blob);
}

function isGeneralAviation(plane) {
  const altitude = numericAltitude(plane);
  const speed = Number(plane.groundSpeed);
  const blob = [plane.description, plane.typeCode, plane.operator].join(" ").toUpperCase();
  return (
    !isAirlinerOrCargo(plane) &&
    !isBusinessJet(plane) &&
    !isHelicopter(plane) &&
    (["A1", "A2"].includes(plane.category) ||
      /(CESSNA|PIPER|CIRRUS|BEECH|DIAMOND|MOONEY|LANCAIR|VANS|VAN'S|ROBINSON)/.test(blob) ||
      /\b(C1[5782][025]|C20[568]|C30[36]|C40[12]|C82|P28|PA|BE3|BE2|DA4|SR2|RV)\b/.test(blob) ||
      (Number.isFinite(speed) && speed < 260 && (altitude == null || altitude < 18000)))
  );
}

function compareDistance(a, b) {
  return Number(a.distanceNm ?? 999999) - Number(b.distanceNm ?? 999999);
}

function compareAltitude(a, b) {
  return Number(numericAltitude(a) ?? 999999) - Number(numericAltitude(b) ?? 999999);
}

function compareSpeed(a, b) {
  return Number(b.groundSpeed ?? 0) - Number(a.groundSpeed ?? 0);
}

function aircraftForScanMode(aircraft, mode) {
  let candidates = [...aircraft];
  if (mode === "airliners") candidates = candidates.filter(isAirlinerOrCargo);
  if (mode === "ga") candidates = candidates.filter(isGeneralAviation);
  if (mode === "helicopters") candidates = candidates.filter(isHelicopter);
  if (mode === "business") candidates = candidates.filter(isBusinessJet);

  if (mode === "lowest") return candidates.sort(compareAltitude);
  if (mode === "fastest") return candidates.sort(compareSpeed);
  return candidates.sort(compareDistance);
}

function isPdxArea(area) {
  const distance = distanceNm(DEFAULT_CENTER, area.center);
  return area.source === "default" || (Number.isFinite(distance) && distance <= 15);
}

function withLiveAtc(candidate, url = LIVE_ATC_PDX_URL) {
  return { ...candidate, liveAtcUrl: url };
}

function atcCandidateFor(plane, monitorArea = DEFAULT_AREA) {
  if (!isPdxArea(monitorArea)) {
    return {
      primary: {
        facility: "Area ATC candidate unavailable",
        frequencies: ["local sector varies"],
      },
      confidence: "Low",
      reason: "This watch area is outside the PDX preset. ADS-B does not include active ATC frequency data, and Flyover only has PDX-area candidate sectors right now.",
      candidates: [],
      liveAtcUrl: LIVE_ATC_HOME_URL,
    };
  }

  if (!plane) {
    return withLiveAtc({
      primary: ATC_CANDIDATES.approach,
      confidence: "Low",
      reason: "No aircraft selected yet.",
      candidates: Object.values(ATC_CANDIDATES),
    });
  }

  const altitude = numericAltitude(plane);
  const distance = Number(plane.distanceNm);
  const heading = Number(plane.track);
  const southbound = Number.isFinite(heading) && heading >= 140 && heading <= 220;
  const closeToPdx = Number.isFinite(distance) && distance <= 8;
  const terminalArea = Number.isFinite(distance) && distance <= 45;
  const highAltitude = altitude != null && altitude >= 18000;

  if (closeToPdx && (altitude == null || altitude < 3500)) {
    return withLiveAtc({
      primary: ATC_CANDIDATES.tower,
      confidence: "Medium",
      reason: "Low and very near PDX, so tower is a plausible candidate. ADS-B cannot confirm the assigned frequency.",
      candidates: [ATC_CANDIDATES.tower, ATC_CANDIDATES.approach, ATC_CANDIDATES.seattle],
    });
  }

  if (terminalArea && !highAltitude) {
    return withLiveAtc({
      primary: ATC_CANDIDATES.approach,
      confidence: "Medium",
      reason: "Inside the PDX terminal area and below cruise altitude, so Portland Approach / Departure is the strongest candidate.",
      candidates: [ATC_CANDIDATES.approach, ATC_CANDIDATES.tower, ATC_CANDIDATES.seattle],
    });
  }

  if (southbound && highAltitude && Number.isFinite(distance) && distance > 80) {
    return withLiveAtc({
      primary: ATC_CANDIDATES.oakland,
      confidence: "Low",
      reason: "High-altitude southbound traffic may later hand off toward Oakland Center. Treat this as a planning hint only.",
      candidates: [ATC_CANDIDATES.seattle, ATC_CANDIDATES.oakland, ATC_CANDIDATES.approach],
    });
  }

  return withLiveAtc({
    primary: ATC_CANDIDATES.seattle,
    confidence: "Low",
    reason: "Outside the close PDX terminal picture or at cruise altitude, so a Seattle Center PDX-area sector is a reasonable candidate.",
    candidates: [ATC_CANDIDATES.seattle, ATC_CANDIDATES.approach, ATC_CANDIDATES.oakland],
  });
}

function findTrackedAircraft(tracker, aircraft) {
  const callsigns = tracker.callsigns.map((value) => value.toUpperCase().trim()).filter(Boolean);
  const registrations = tracker.registrations.map((value) => value.toUpperCase().trim()).filter(Boolean);
  if (!callsigns.length && !registrations.length) return null;

  return (
    aircraft.find((plane) => {
      const callsign = plane.callsign.toUpperCase();
      const registration = plane.registration.toUpperCase();
      return callsigns.includes(callsign) || registrations.includes(registration);
    }) || null
  );
}

function normalizeKey(value) {
  return cleanText(value).toUpperCase();
}

function followTargetFromAircraft(plane) {
  if (!plane) return null;

  return {
    id: normalizeKey(plane.hex || plane.callsign || plane.registration || plane.id),
    label: aircraftLabel(plane),
    hex: normalizeKey(plane.hex),
    callsign: normalizeKey(plane.callsign),
    registration: normalizeKey(plane.registration),
    lastPosition: Number.isFinite(plane.lat) && Number.isFinite(plane.lon)
      ? { lat: plane.lat, lon: plane.lon }
      : null,
    radiusNm: 120,
  };
}

function loadFollowTarget() {
  try {
    const saved = window.localStorage.getItem(FOLLOW_TARGET_STORAGE_KEY);
    if (!saved) return null;
    const target = JSON.parse(saved);
    if (!target?.id && !target?.hex && !target?.callsign && !target?.registration) return null;
    return {
      id: normalizeKey(target.id || target.hex || target.callsign || target.registration),
      label: cleanText(target.label) || normalizeKey(target.id),
      hex: normalizeKey(target.hex),
      callsign: normalizeKey(target.callsign),
      registration: normalizeKey(target.registration),
      lastPosition: target.lastPosition || null,
      radiusNm: clampNumber(target.radiusNm, 20, 250, 120),
    };
  } catch {
    return null;
  }
}

function aircraftMatchesFollowTarget(plane, target) {
  if (!plane || !target) return false;
  const hex = normalizeKey(plane.hex);
  const callsign = normalizeKey(plane.callsign);
  const registration = normalizeKey(plane.registration);

  return Boolean(
    (target.hex && hex && target.hex === hex) ||
      (target.callsign && callsign && target.callsign === callsign) ||
      (target.registration && registration && target.registration === registration) ||
      (target.id && [hex, callsign, registration].includes(target.id))
  );
}

function findFollowedAircraft(aircraft, target) {
  if (!target) return null;
  return aircraft.find((plane) => aircraftMatchesFollowTarget(plane, target)) || null;
}

function AirlineMark({ identity }) {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => setLogoFailed(false), [identity.logoPath]);

  if (identity.type === "law-enforcement") {
    return <div className="ops-police-mark" aria-label="Law enforcement aircraft"><span>Police</span></div>;
  }

  if (identity.logoPath && !logoFailed) {
    return (
      <div className="ops-airline-logo">
        <img src={identity.logoPath} alt="" onError={() => setLogoFailed(true)} />
      </div>
    );
  }

  return (
    <div className="ops-aircraft-mark" aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
}

function WallAircraftDisplay({
  activeScanMode,
  displayedAircraftCount,
  followTarget,
  hiddenGroundCount,
  lastUpdated,
  monitorArea,
  onShowOnMap,
  onStopFollow,
  selectedAircraft,
  selectedAtc,
  status,
}) {
  const [resolvedPlace, setResolvedPlace] = useState("");
  const [resolvedRoute, setResolvedRoute] = useState(null);
  const sourceRoute = selectedAircraft ? getRouteForAircraft(selectedAircraft) : null;
  const hasSourceRoute = Boolean(
    sourceRoute?.origin ||
      sourceRoute?.destination ||
      sourceRoute?.originName ||
      sourceRoute?.destinationName
  );
  const displayRoute = hasSourceRoute ? sourceRoute : resolvedRoute;
  const hasDisplayRoute = Boolean(
    displayRoute?.origin || displayRoute?.destination || displayRoute?.originName || displayRoute?.destinationName
  );
  const statusText = followTarget
    ? `Following ${followTarget.label}`
    : `${displayedAircraftCount.toLocaleString()} aircraft in rotation${hiddenGroundCount ? ` · ${hiddenGroundCount} ground hidden` : ""}`;
  const tickerText = selectedAircraft
    ? `${aircraftTypeLabel(selectedAircraft)} ${locationText(selectedAircraft).toLowerCase()} at ${formatAlt(selectedAircraft.altitude)}, ${movementState(selectedAircraft).toLowerCase()}.${hasDisplayRoute ? ` Route ${formatRoute(displayRoute)}.` : " Route unavailable."}`
    : followTarget
      ? `Tracking ${followTarget.label}. Waiting for its next position update.`
      : `Scan active. Monitoring ${monitorArea.label} for the next aircraft.`;
  const hasDistinctCallsign = Boolean(
    selectedAircraft?.callsign &&
      normalizeKey(selectedAircraft.callsign) !== normalizeKey(selectedAircraft.registration)
  );
  const routeOrigin = displayRoute?.origin || displayRoute?.originName;
  const routeDestination = displayRoute?.destination || displayRoute?.destinationName;
  const airlineIdentity = getAirlineIdentity(selectedAircraft || {});
  const coordinateLocation = Number.isFinite(selectedAircraft?.lat) && Number.isFinite(selectedAircraft?.lon)
    ? `Over ${selectedAircraft.lat.toFixed(3)}, ${selectedAircraft.lon.toFixed(3)}`
    : "Position unavailable";
  const resolvedLocation = resolvedPlace
    ? `${selectedAircraft?.isOnGround ? "At" : "Over"} ${resolvedPlace}`
    : coordinateLocation;

  useEffect(() => {
    if (!selectedAircraft || !Number.isFinite(selectedAircraft.lat) || !Number.isFinite(selectedAircraft.lon)) {
      setResolvedPlace("");
      return undefined;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      lat: selectedAircraft.lat,
      lon: selectedAircraft.lon,
      altitude: selectedAircraft.altitude === "ground" ? 0 : selectedAircraft.altitude || "",
    });
    setResolvedPlace("");
    fetch(`/api/location?${params}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((data) => {
        if (data?.ok && data.label) setResolvedPlace(data.label);
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResolvedPlace("");
      });

    return () => controller.abort();
  }, [selectedAircraft?.id, selectedAircraft?.lat, selectedAircraft?.lon, selectedAircraft?.altitude]);

  useEffect(() => {
    const callsign = selectedAircraft?.callsign?.trim().toUpperCase() || "";
    setResolvedRoute(null);
    if (hasSourceRoute || !/^[A-Z]{3}\d/.test(callsign)) return undefined;

    const controller = new AbortController();
    const params = new URLSearchParams({
      callsign,
      hex: selectedAircraft.hex || "",
      registration: selectedAircraft.registration || "",
      lat: selectedAircraft.lat,
      lon: selectedAircraft.lon,
      track: selectedAircraft.track ?? "",
      altitude: selectedAircraft.altitude === "ground" ? 0 : selectedAircraft.altitude ?? "",
      speed: selectedAircraft.groundSpeed ?? "",
      observedAt: Date.now(),
    });
    fetch(`/api/route?${params}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((data) => {
        if (data?.ok && data.found && data.route && routeCandidateFitsAircraft(data.route, selectedAircraft)) {
          setResolvedRoute(data.route);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [selectedAircraft?.hex, selectedAircraft?.registration, selectedAircraft?.callsign, selectedAircraft?.lat, selectedAircraft?.lon, selectedAircraft?.track, selectedAircraft?.altitude, selectedAircraft?.groundSpeed, hasSourceRoute]);

  const displayTickerText = selectedAircraft
    ? `${aircraftTypeLabel(selectedAircraft)} ${resolvedLocation.toLowerCase()} at ${formatAlt(selectedAircraft.altitude)}, ${movementState(selectedAircraft).toLowerCase()}.${hasDisplayRoute ? ` Route ${formatRoute(displayRoute)}.` : " Route unavailable."}`
    : tickerText;

  return (
    <section className="wall-sign ops-wall-sign" aria-label="Flyover wall display">
      {selectedAircraft ? (
        <div className="ops-display">
          <section className="ops-aircraft-identity">
            <AirlineMark identity={airlineIdentity} />
            <div className="ops-aircraft-copy">
              <span className="kicker">Operator / owner</span>
              <p className="ops-operator">{airlineIdentity.displayName}</p>
              <div className="ops-aircraft-type-line">
                <img className="aircraft-type-icon ops-aircraft-type-icon" src={getAircraftIconPath(selectedAircraft)} alt="" aria-hidden="true" title={getAircraftIconLabel(selectedAircraft)} />
                <strong className="ops-aircraft-type">{aircraftTypeLabel(selectedAircraft)}</strong>
              </div>
              <div className="ops-flight-reference">
                {hasDistinctCallsign && <b>{selectedAircraft.callsign}</b>}
                {selectedAircraft.registration && <span>{selectedAircraft.registration}</span>}
                {!hasDistinctCallsign && !selectedAircraft.registration && <span>{selectedAircraft.hex}</span>}
              </div>
            </div>
            {!hasDisplayRoute && (
              <div className="ops-route-note">
                <span aria-hidden="true">×</span>
                <div>
                  <strong>Route unavailable</strong>
                  <small>No filed route available</small>
                </div>
              </div>
            )}
          </section>

          <section className="ops-journey">
            <span className="kicker">{hasDisplayRoute ? (hasSourceRoute ? "Confirmed route" : displayRoute.routeConfidence || "Likely route") : "Current position"}</span>
            {hasDisplayRoute && routeOrigin && routeDestination ? (
              <div className="ops-route-codes">
                <div className="ops-route-airport">
                  <strong>{routeOrigin}</strong>
                  {displayRoute.originLabel && <small>{displayRoute.originLabel}</small>}
                </div>
                <span className="ops-route-arrow" aria-hidden="true">→</span>
                <div className="ops-route-airport">
                  <strong>{routeDestination}</strong>
                  {displayRoute.destinationLabel && <small>{displayRoute.destinationLabel}</small>}
                </div>
              </div>
            ) : (
              <strong className="ops-position-headline">{resolvedLocation}</strong>
            )}
            {hasDisplayRoute && (
              <div className="ops-location-line">
                <span className="ops-pin" aria-hidden="true" />
                <div>
                  <strong>{resolvedLocation}</strong>
                  <small>{followTarget ? "Follow mode active" : `${monitorArea.label} · ${activeScanMode.label}`}</small>
                </div>
              </div>
            )}
            {!hasDisplayRoute && (
              <p className="ops-area-context">{followTarget ? "Follow mode active" : `${monitorArea.label} · ${activeScanMode.label}`}</p>
            )}
            <div className="ops-context-actions">
              <button className="ops-show-map" onClick={onShowOnMap}>Show on map</button>
              {followTarget && <button className="ops-stop-follow" onClick={onStopFollow}>Unfollow</button>}
            </div>
          </section>

          <section className="ops-readouts" aria-label="Aircraft details">
            <div className="ops-metric">
              <span className="ops-metric-icon">ALT</span>
              <div><small>Altitude</small><strong>{formatAlt(selectedAircraft.altitude)}</strong></div>
            </div>
            <div className="ops-metric">
              <span className="ops-metric-icon">SPD</span>
              <div><small>Speed</small><strong>{formatSpeed(selectedAircraft.groundSpeed)}</strong></div>
            </div>
            <div className="ops-metric">
              <span className="ops-metric-icon">TRK</span>
              <div><small>Track</small><strong>{formatHeading(selectedAircraft.track)}</strong></div>
            </div>
            <div className="ops-metric">
              <span className="ops-metric-icon">V/S</span>
              <div><small>Vertical</small><strong>{movementState(selectedAircraft)} <em>{formatRate(selectedAircraft.verticalRate)}</em></strong></div>
            </div>
            <div className="ops-atc">
              <span className="ops-metric-icon">ATC</span>
              <div>
                <small>Nearby ATC · {selectedAtc.confidence} confidence</small>
                <strong>{selectedAtc.primary.facility}</strong>
                <p>{selectedAtc.primary.frequencies.join(" / ")}</p>
                <a href={selectedAtc.liveAtcUrl || LIVE_ATC_HOME_URL} target="_blank" rel="noreferrer">Listen on LiveATC</a>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="sign-empty">
          <span className="kicker amber">{followTarget ? "Follow active" : "Scan active"}</span>
          <strong>{tickerText}</strong>
        </div>
      )}

      <footer className="sign-ticker ops-ticker">
        <span>{followTarget ? "FOLLOW" : "LIVE"}</span>
        <p>{displayTickerText}</p>
        <small>{lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : status} · {statusText}</small>
      </footer>
    </section>
  );
}

export default function App() {
  const [viewMode, setViewMode] = useState("wall");
  const [presentationMode, setPresentationMode] = useState(false);
  const [displayMode, setDisplayMode] = useState(loadDisplayMode);
  const [displayPrefs, setDisplayPrefs] = useState(loadDisplayPrefs);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lastSuccessAt, setLastSuccessAt] = useState(null);
  const [feedError, setFeedError] = useState(null);
  const kioskFullscreenRef = useRef(false);
  const systemReducedMotion = usePrefersReducedMotion();
  const reducedMotion = displayPrefs.motion === "reduced" || (displayPrefs.motion === "system" && systemReducedMotion);
  const wakeLockState = useWakeLock(presentationMode);
  const kioskIdle = useIdle(presentationMode && !pickerOpen, 3500);
  const [setupOpen, setSetupOpen] = useState(false);
  const [monitorArea, setMonitorArea] = useState(loadMonitorArea);
  const [drawMode, setDrawMode] = useState(false);
  const [pickCenterMode, setPickCenterMode] = useState(false);
  const [mapFocusRequest, setMapFocusRequest] = useState(0);
  const [draftBounds, setDraftBounds] = useState(null);
  const [areaNotice, setAreaNotice] = useState("");
  const [followTarget, setFollowTarget] = useState(loadFollowTarget);
  const [aircraft, setAircraft] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [status, setStatus] = useState("Loading aircraft...");
  const [query, setQuery] = useState("");
  const [scanMode, setScanMode] = useState("nearest");
  const [autoRefresh, setAutoRefresh] = useState(true);
  // Classic keeps its original auto-rotation. The newer display styles start with
  // flight cycling off so the chosen flight stays on screen (toggle in Display).
  const [rotationPaused, setRotationPaused] = useState(() => loadDisplayMode() !== "classic");
  const [hideGroundAircraft, setHideGroundAircraft] = useState(() => {
    try {
      const saved = window.localStorage.getItem(HIDE_GROUND_STORAGE_KEY);
      return saved == null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  const fetchAircraft = useCallback(async () => {
    try {
      const fetchRadiusNm = monitorArea.fetchRadiusNm || monitorArea.radiusNm || DEFAULT_RADIUS_NM;
      const params = new URLSearchParams({
        lat: monitorArea.center.lat,
        lon: monitorArea.center.lon,
        dist: fetchRadiusNm,
      });

      const response = await fetch(`/api/aircraft?${params.toString()}`);
      const responseText = await response.text();
      if (!responseText.trim()) {
        throw new Error(`Aircraft service returned an empty response (${response.status}).`);
      }

      let data;
      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error(`Aircraft service returned an invalid response (${response.status}).`);
      }

      if (!data.ok) {
        setFeedError(data.error || "Aircraft data failed.");
        setStatus(data.error || "Aircraft data failed.");
        setAircraft([]);
        setLastUpdated(data.fetchedAt || new Date().toISOString());
        return;
      }

      const normalized = (data.aircraft || [])
        .map((plane) => normalizeAircraft(plane, monitorArea))
        .filter((plane) => plane.id && Number.isFinite(plane.lat) && Number.isFinite(plane.lon));

      setAircraft(normalized);
      setLastUpdated(data.fetchedAt || new Date().toISOString());
      setLastSuccessAt(Date.now());
      setFeedError(null);
      setStatus(`${normalized.length} aircraft loaded around ${monitorArea.label}`);
    } catch (error) {
      setFeedError(error.message);
      setStatus(`Could not load aircraft: ${error.message}`);
    }
  }, [monitorArea]);

  const areaAircraft = useMemo(() => {
    return aircraft.filter((plane) => areaContainsAircraft(monitorArea, plane));
  }, [aircraft, monitorArea]);

  const visibleAircraft = useMemo(() => {
    if (!hideGroundAircraft) return areaAircraft;
    return areaAircraft.filter((plane) => !isGroundAircraft(plane));
  }, [areaAircraft, hideGroundAircraft]);

  const hiddenGroundCount = areaAircraft.length - visibleAircraft.length;

  const wallAircraft = useMemo(() => {
    return aircraftForScanMode(visibleAircraft, scanMode);
  }, [visibleAircraft, scanMode]);

  const followedAircraft = useMemo(() => {
    return findFollowedAircraft(aircraft, followTarget);
  }, [aircraft, followTarget]);

  // Keep the same aircraft on screen when a 15 s refresh re-sorts the list,
  // instead of whichever aircraft now happens to sit at the same index.
  const previousWallAircraftRef = useRef(wallAircraft);
  useLayoutEffect(() => {
    const previous = previousWallAircraftRef.current;
    previousWallAircraftRef.current = wallAircraft;
    if (previous === wallAircraft || followTarget) return;
    const previousId = previous[activeIndex]?.id;
    if (!previousId) return;
    const nextIndex = wallAircraft.findIndex((plane) => plane.id === previousId);
    if (nextIndex >= 0 && nextIndex !== activeIndex) setActiveIndex(nextIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallAircraft]);

  const selectedAircraft = followTarget
    ? followedAircraft
    : wallAircraft[activeIndex] || wallAircraft[0] || null;
  const selectedAtc = useMemo(
    () => atcCandidateFor(selectedAircraft, monitorArea),
    [selectedAircraft, monitorArea]
  );
  const activeScanMode = SCAN_MODES.find((mode) => mode.value === scanMode) || SCAN_MODES[0];

  const radarAircraft = useMemo(() => {
    const q = query.trim().toLowerCase();
    const searched = q
          ? visibleAircraft.filter((plane) => {
              const blob = [
                plane.callsign,
                plane.registration,
                plane.hex,
                plane.typeCode,
                plane.description,
                plane.operator,
                plane.origin,
                plane.destination,
                plane.originName,
                plane.destinationName,
                plane.squawk,
                plane.category,
              ]
            .join(" ")
            .toLowerCase();
          return blob.includes(q);
        })
      : visibleAircraft;

    return aircraftForScanMode(searched, scanMode);
  }, [visibleAircraft, query, scanMode]);

  const trackedFlights = useMemo(() => {
    return TRIP_TRACKERS.map((tracker) => {
      const trackedAircraft = findTrackedAircraft(tracker, areaAircraft);
      const hiddenOnGround =
        hideGroundAircraft && trackedAircraft && isGroundAircraft(trackedAircraft);

      return {
        ...tracker,
        aircraft: hiddenOnGround ? null : trackedAircraft,
        hiddenOnGround,
      };
    });
  }, [areaAircraft, hideGroundAircraft]);

  const stepAircraft = useCallback(
    (direction) => {
      setFollowTarget(null);
      setRotationPaused(true);
      setActiveIndex((index) => {
        if (!wallAircraft.length) return 0;
        return (index + direction + wallAircraft.length) % wallAircraft.length;
      });
    },
    [wallAircraft.length]
  );

  function selectPlane(plane) {
    setFollowTarget(null);
    const index = wallAircraft.findIndex((candidate) => candidate.id === plane.id);
    setActiveIndex(index >= 0 ? index : 0);
    setRotationPaused(true);
  }

  function startFollowAircraft(plane) {
    const target = followTargetFromAircraft(plane);
    if (!target) return;

    setFollowTarget({
      ...target,
      returnArea: monitorArea.source === "follow" ? DEFAULT_AREA : monitorArea,
    });
    setRotationPaused(true);
    setDrawMode(false);
    setDraftBounds(null);
    setViewMode("wall");
    setAreaNotice(`Following ${target.label}.`);
    if (target.lastPosition) {
      setMonitorArea(makeCircleArea(target.lastPosition, target.radiusNm, `FOLLOW ${target.label}`, "follow"));
    }
  }

  function stopFollowAircraft() {
    const returnArea = followTarget?.returnArea
      ? sanitizeMonitorArea(followTarget.returnArea)
      : DEFAULT_AREA;
    setFollowTarget(null);
    setMonitorArea(returnArea);
    setRotationPaused(false);
    setAreaNotice(`Monitoring ${returnArea.label}.`);
  }

  function updateCircleRadius(radius) {
    const label = monitorArea.source === "default" ? "PDX AREA" : monitorArea.label;
    setMonitorArea(makeCircleArea(monitorArea.center, radius, label, monitorArea.source || "custom"));
    setAreaNotice("");
  }

  function resetToPdxArea() {
    setFollowTarget(null);
    setMonitorArea(DEFAULT_AREA);
    setDraftBounds(null);
    setDrawMode(false);
    setPickCenterMode(false);
    setAreaNotice("Monitoring PDX AREA.");
  }

  function startDrawArea() {
    setFollowTarget(null);
    setViewMode("radar");
    setPresentationMode(false);
    setDrawMode(true);
    setPickCenterMode(false);
    setDraftBounds(null);
    setAreaNotice("Pencil mode active: press, trace the boundary, then release to close it.");
  }

  function cancelDrawArea() {
    setDrawMode(false);
    setDraftBounds(null);
    setAreaNotice("");
  }

  function toggleRemoteAreaMode() {
    setFollowTarget(null);
    setViewMode("radar");
    setPresentationMode(false);
    setDrawMode(false);
    setDraftBounds(null);
    setPickCenterMode((active) => !active);
    setAreaNotice(pickCenterMode ? "" : "Remote Area active: move the map with the directional pad, then choose Use map center.");
  }

  function applyRemoteArea(center) {
    const radius = monitorArea.type === "circle" ? monitorArea.radiusNm : 20;
    const area = makeCircleArea(center, radius, "REMOTE AREA", "remote");
    setFollowTarget(null);
    setMonitorArea(area);
    setPickCenterMode(false);
    setAreaNotice(`Monitoring ${area.label}.`);
  }

  function applyDrawnArea(points) {
    const area = makePolygonArea(points);
    setFollowTarget(null);
    setMonitorArea(area);
    setDraftBounds(null);
    setDrawMode(false);
    setAreaNotice(`Monitoring ${area.label}.`);
  }

  function useBrowserLocation() {
    if (!navigator.geolocation) {
      setAreaNotice("Browser location is unavailable here.");
      return;
    }

    setAreaNotice("Waiting for browser location permission...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const center = {
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        };
        const nextRadius = monitorArea.type === "circle" ? monitorArea.radiusNm : 20;
        const area = makeCircleArea(center, nextRadius, "MY LOCATION", "location");
        setFollowTarget(null);
        setMonitorArea(area);
        setDraftBounds(null);
        setDrawMode(false);
        setAreaNotice("Monitoring MY LOCATION.");
      },
      (error) => {
        setAreaNotice(error.message || "Could not read browser location.");
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
    );
  }

  useEffect(() => {
    fetchAircraft();
  }, [fetchAircraft]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(fetchAircraft, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, fetchAircraft]);

  useEffect(() => {
    setActiveIndex(0);
  }, [scanMode, hideGroundAircraft, monitorArea]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HIDE_GROUND_STORAGE_KEY, String(hideGroundAircraft));
    } catch {
      // localStorage can be unavailable in private or restricted browser contexts.
    }
  }, [hideGroundAircraft]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MONITOR_AREA_STORAGE_KEY, JSON.stringify(monitorArea));
    } catch {
      // localStorage can be unavailable in private or restricted browser contexts.
    }
  }, [monitorArea]);

  useEffect(() => {
    try {
      if (followTarget) {
        window.localStorage.setItem(FOLLOW_TARGET_STORAGE_KEY, JSON.stringify(followTarget));
      } else {
        window.localStorage.removeItem(FOLLOW_TARGET_STORAGE_KEY);
      }
    } catch {
      // localStorage can be unavailable in private or restricted browser contexts.
    }
  }, [followTarget]);

  useEffect(() => {
    if (!followTarget || !followedAircraft) return;
    if (!Number.isFinite(followedAircraft.lat) || !Number.isFinite(followedAircraft.lon)) return;

    const center = { lat: followedAircraft.lat, lon: followedAircraft.lon };
    const distanceFromCenter = distanceNm(monitorArea.center, center);
    const nextTarget = {
      ...followTarget,
      label: aircraftLabel(followedAircraft),
      lastPosition: center,
    };

    if (JSON.stringify(nextTarget) !== JSON.stringify(followTarget)) {
      setFollowTarget(nextTarget);
    }

    if (monitorArea.source !== "follow" || !Number.isFinite(distanceFromCenter) || distanceFromCenter > 8) {
      setMonitorArea(makeCircleArea(center, followTarget.radiusNm || 120, `FOLLOW ${aircraftLabel(followedAircraft)}`, "follow"));
    }
  }, [followTarget, followedAircraft, monitorArea.center, monitorArea.source]);

  useEffect(() => {
    if (!presentationMode) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") setPresentationMode(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [presentationMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DISPLAY_MODE_STORAGE_KEY, displayMode);
    } catch {
      // localStorage can be unavailable in private or restricted browser contexts.
    }
  }, [displayMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(displayPrefs));
    } catch {
      // localStorage can be unavailable in private or restricted browser contexts.
    }
  }, [displayPrefs]);

  // Optional display-style cycling (off by default). It never changes the selected flight.
  useEffect(() => {
    if (!displayPrefs.cycleViews || viewMode !== "wall" || pickerOpen) return undefined;
    const ids = DISPLAY_MODES.map((mode) => mode.id);
    const timer = window.setInterval(() => {
      setDisplayMode((current) => ids[(ids.indexOf(current) + 1) % ids.length]);
    }, displayPrefs.cycleSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [displayPrefs.cycleViews, displayPrefs.cycleSeconds, viewMode, pickerOpen]);

  useEffect(() => {
    if (viewMode !== "wall") return undefined;
    function handleKey(event) {
      const tag = (event.target && event.target.tagName) || "";
      if (/INPUT|SELECT|TEXTAREA/.test(tag) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "]" || event.key === "[") {
        const ids = DISPLAY_MODES.map((mode) => mode.id);
        const step = event.key === "]" ? 1 : -1;
        setDisplayMode((current) => ids[(ids.indexOf(current) + step + ids.length) % ids.length]);
      } else if (event.key === "d" || event.key === "D") {
        setPickerOpen(true);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [viewMode]);

  // Leaving presentation by any route also leaves browser full screen.
  useEffect(() => {
    if (!presentationMode && kioskFullscreenRef.current) {
      kioskFullscreenRef.current = false;
      exitFullscreen();
    }
  }, [presentationMode]);

  useEffect(() => {
    function handleFullscreenChange() {
      if (!isFullscreen() && kioskFullscreenRef.current) {
        kioskFullscreenRef.current = false;
        setPresentationMode(false);
      }
    }
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  function changeDisplayMode(id) {
    setDisplayMode(id);
    setViewMode("wall");
  }

  function startKiosk() {
    setPickerOpen(false);
    setViewMode("wall");
    setPresentationMode(true);
    if (fullscreenSupported()) {
      kioskFullscreenRef.current = true;
      requestFullscreen();
    }
  }

  function updateDisplayPrefs(patch) {
    setDisplayPrefs((prefs) => ({ ...prefs, ...patch }));
  }

  useEffect(() => {
    if (activeIndex < wallAircraft.length) return;
    setActiveIndex(0);
  }, [activeIndex, wallAircraft.length]);

  useEffect(() => {
    if (followTarget || rotationPaused || wallAircraft.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % wallAircraft.length);
    }, ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [followTarget, rotationPaused, wallAircraft.length]);

  return (
    <main className={`app ${viewMode}-mode ${presentationMode ? "presentation-mode" : ""} display-${displayMode} ${reducedMotion ? "motion-reduced" : ""}`}>
      {presentationMode && (
        <div className={`kiosk-controls ${kioskIdle ? "is-idle" : ""}`}>
          <button className="presentation-exit kiosk-display" onClick={() => setPickerOpen(true)} aria-label="Change display style">
            {modeLabel(displayMode)}
          </button>
          <button
            className="presentation-exit kiosk-exit"
            onClick={() => setPresentationMode(false)}
            aria-label="Exit presentation and return to Wall Mode"
          >
            <span aria-hidden="true">×</span> Exit
          </button>
        </div>
      )}
      <header className="app-header">
        <div className="brand-lockup">
          <span className="brand-emblem" aria-hidden="true"><i /><i /><i /></span>
          <strong>FLY<span>OVER</span></strong>
          <small>{monitorArea.label}</small>
        </div>
        <nav className="mode-switch" aria-label="Display mode">
          <button
            className={viewMode === "wall" ? "active" : ""}
            onClick={() => {
              setPresentationMode(false);
              setViewMode("wall");
            }}
          >
            <span className="mode-glyph wall-glyph" aria-hidden="true" /> Wall Mode
          </button>
          <button
            className={viewMode === "radar" ? "active" : ""}
            onClick={() => {
              setPresentationMode(false);
              setViewMode("radar");
            }}
          >
            <span className="mode-glyph radar-glyph" aria-hidden="true" /> Radar / Setup
          </button>
          {viewMode === "wall" && (
            <button
              className={presentationMode ? "active" : ""}
              onClick={() => {
                setViewMode("wall");
                setPresentationMode(true);
              }}
            >
              <span className="mode-glyph presentation-glyph" aria-hidden="true" /> Presentation
            </button>
          )}
          <button
            className="display-picker-button"
            onClick={() => setPickerOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
          >
            <span className="mode-glyph display-glyph" aria-hidden="true" /> Display: <b>{modeLabel(displayMode)}</b>
          </button>
          <button onClick={startKiosk} title="Full-screen kiosk for wall displays">
            <span className="mode-glyph kiosk-glyph" aria-hidden="true" /> Kiosk
          </button>
        </nav>
      </header>

      {viewMode === "wall" ? (
        <section className="wall-layout" aria-label="Flyover wall mode">
          {displayMode === "classic" ? (
          <WallAircraftDisplay
            activeScanMode={activeScanMode}
            displayedAircraftCount={wallAircraft.length}
            followTarget={followTarget}
            hiddenGroundCount={hideGroundAircraft ? hiddenGroundCount : 0}
            lastUpdated={lastUpdated}
            monitorArea={monitorArea}
            onShowOnMap={() => {
              setPresentationMode(false);
              setMapFocusRequest((value) => value + 1);
              setViewMode("radar");
            }}
            onStopFollow={stopFollowAircraft}
            selectedAircraft={selectedAircraft}
            selectedAtc={selectedAtc}
            status={status}
          />
          ) : (
            <Suspense fallback={<section className="dm-loading">Loading display…</section>}>
              <DisplayStage
                mode={displayMode}
                plane={selectedAircraft}
                aircraft={wallAircraft}
                boardAircraft={wallAircraft}
                monitorArea={monitorArea}
                feed={{ lastSuccessAt, error: feedError, autoRefresh }}
                followTarget={followTarget}
                reducedMotion={reducedMotion}
                onSelectPlane={selectPlane}
                scanLabel={activeScanMode.label}
                routeFits={routeCandidateFitsAircraft}
              />
            </Suspense>
          )}

          {!presentationMode && (
            <>
              <div className="wall-utility-bar ops-console">
                <div className="ops-console-actions">
                  <button onClick={() => stepAircraft(-1)}>Previous</button>
                  <button onClick={() => setRotationPaused((value) => !value)}>{rotationPaused ? "Resume" : "Pause"}</button>
                  <button onClick={() => stepAircraft(1)}>Next</button>
                </div>
                <label className="ops-console-toggle">
                  <input type="checkbox" checked={hideGroundAircraft} onChange={(event) => setHideGroundAircraft(event.target.checked)} />
                  <span>Hide ground aircraft</span>
                </label>
                <label className="ops-console-select">
                  <span>Scan mode</span>
                  <select value={scanMode} onChange={(event) => setScanMode(event.target.value)}>
                    {SCAN_MODES.map((mode) => <option value={mode.value} key={mode.value}>{mode.label}</option>)}
                  </select>
                </label>
                <label className="ops-console-select radius-select">
                  <span>Radius</span>
                  <select value={monitorArea.radiusNm} onChange={(event) => updateCircleRadius(Number(event.target.value))}>
                    {RADIUS_OPTIONS.map((radius) => <option value={radius} key={radius}>{radius} NM</option>)}
                  </select>
                </label>
                <div className="ops-sync"><i /> <span>{autoRefresh ? "Synced" : "Manual"}<small>{lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : "Syncing"}</small></span></div>
                <button onClick={() => setSetupOpen((value) => !value)} aria-expanded={setupOpen}>
                  {setupOpen ? "Close setup" : "Setup"}
                </button>
              </div>
              <aside className={`wall-controls ${setupOpen ? "open" : ""}`} aria-label="Wall controls">
              <section className="control-bank rotation-controls">
                <span className="kicker">Rotation</span>
                <div className="button-row">
                  <button onClick={() => stepAircraft(-1)}>Previous</button>
                  <button onClick={() => setRotationPaused((value) => !value)}>
                    {rotationPaused ? "Resume" : "Pause"}
                  </button>
                  <button onClick={() => stepAircraft(1)}>Next</button>
                </div>
                <p>
                  {rotationPaused
                    ? "Rotation paused"
                    : `Rotating every ${ROTATION_MS / 1000} seconds`}
                </p>
              </section>

              <section className="control-bank setup-controls">
                <label>
                  <span className="kicker">Scan mode</span>
                  <select value={scanMode} onChange={(event) => setScanMode(event.target.value)}>
                    {SCAN_MODES.map((mode) => (
                      <option value={mode.value} key={mode.value}>
                        {mode.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="toggle-control">
                  <input
                    type="checkbox"
                    checked={hideGroundAircraft}
                    onChange={(event) => setHideGroundAircraft(event.target.checked)}
                  />
                  <span>Hide ground aircraft</span>
                </label>
                <label>
                  <span className="kicker">Area radius</span>
                  <select
                    value={monitorArea.radiusNm}
                    onChange={(event) => updateCircleRadius(Number(event.target.value))}
                  >
                    {RADIUS_OPTIONS.map((radius) => (
                      <option value={radius} key={radius}>
                        {radius} NM
                      </option>
                    ))}
                  </select>
                </label>
              </section>

              <section className="control-bank data-controls">
                <span className="kicker">Data</span>
                <div className="button-row split">
                  <button onClick={fetchAircraft}>Refresh</button>
                  <button onClick={() => setAutoRefresh((value) => !value)}>
                    Auto {autoRefresh ? "on" : "off"}
                  </button>
                  <button onClick={() => setPresentationMode(true)}>Presentation</button>
                </div>
                <p>adsb.fi open ADS-B data via /api/aircraft</p>
              </section>

              <section className="control-bank area-controls">
                <span className="kicker">Monitor area</span>
                <div className="button-row split">
                  <button
                    onClick={() => {
                      setViewMode("radar");
                      setPresentationMode(false);
                    }}
                  >
                    Setup map
                  </button>
                  <button onClick={useBrowserLocation}>Use my location</button>
                </div>
                <p>{areaSummary(monitorArea)}</p>
              </section>

              {followTarget && (
                <section className="control-bank follow-controls">
                  <span className="kicker amber">Follow Mode</span>
                  <strong>{followTarget.label}</strong>
                  <div className="button-row split">
                    <button onClick={stopFollowAircraft}>Stop follow</button>
                    <a href={selectedAtc.liveAtcUrl || LIVE_ATC_HOME_URL} target="_blank" rel="noreferrer">
                      Listen
                    </a>
                  </div>
                  <p>ADS-B does not include the exact frequency. Flyover shows likely ATC candidates only.</p>
                </section>
              )}

              <section className="control-bank upcoming">
                <span className="kicker">Up next / {activeScanMode.label}</span>
                {wallAircraft.slice(0, 5).map((plane, index) => (
                  <button
                    key={`${plane.id}-${index}`}
                    className={plane.id === selectedAircraft?.id ? "active" : ""}
                    onClick={() => {
                      setActiveIndex(index);
                      setRotationPaused(true);
                    }}
                  >
                    <span className="ops-upcoming-flight">
                      <img className="aircraft-type-icon" src={getAircraftIconPath(plane)} alt="" aria-hidden="true" title={getAircraftIconLabel(plane)} />
                      <span>{aircraftLabel(plane)}</span>
                    </span>
                    <small>{formatAlt(plane.altitude)} · {formatRoute(plane)}</small>
                  </button>
                ))}
                {!wallAircraft.length && <p>Scan active. Waiting for the next match.</p>}
              </section>

              <section className="control-bank trip-watch">
                <span className="kicker amber">Trip watch structure</span>
                {trackedFlights.map((tracker) => (
                  <div key={tracker.id}>
                    <strong>{tracker.name}</strong>
                    {tracker.hiddenOnGround ? (
                      <p>Tracked aircraft is on the ground. Turn off Hide Ground Aircraft to view it.</p>
                    ) : tracker.aircraft ? (
                      <p>
                        {locationText(tracker.aircraft)} · {formatAlt(tracker.aircraft.altitude)} ·{" "}
                        {formatSpeed(tracker.aircraft.groundSpeed)} ·{" "}
                        {aircraftTypeLabel(tracker.aircraft)} · {formatRoute(tracker.aircraft)}
                      </p>
                    ) : (
                      <p>Waiting for a known callsign or registration.</p>
                    )}
                  </div>
                ))}
              </section>
            </aside>
            </>
          )}
        </section>
      ) : (
        <section className="radar-layout" aria-label="Radar setup mode">
          <Suspense
            fallback={
              <section className="map-wrap map-loading">
                <div className="radar-overlay">
                  <span className="kicker">Radar / Setup</span>
                  <strong>Loading map...</strong>
                </div>
              </section>
            }
          >
            <RadarMap
              aircraft={visibleAircraft}
              center={monitorArea.center}
              draftBounds={draftBounds}
              drawMode={drawMode}
              focusRequest={mapFocusRequest}
              onCenterPicked={applyRemoteArea}
              monitorArea={monitorArea}
              onAreaDrawn={applyDrawnArea}
              onCancelDrawArea={cancelDrawArea}
              onDraftBoundsChange={setDraftBounds}
              pickCenterMode={pickCenterMode}
              onSelectPlane={selectPlane}
              selectedAircraft={selectedAircraft}
              status={status}
            />
          </Suspense>

          <aside className="radar-panel">
            <section className="control-bank">
              <span className="kicker amber">Monitor area</span>
              <p>{areaSummary(monitorArea)}</p>
              {areaNotice && <p className="area-notice">{areaNotice}</p>}
              <div className="button-row split area-actions">
                <button onClick={useBrowserLocation}>Use my location</button>
                <button onClick={drawMode ? cancelDrawArea : startDrawArea}>
                  <span className="draw-tool-icon" aria-hidden="true">✎</span>
                  {drawMode ? "Cancel draw" : "Draw area"}
                </button>
                <button onClick={toggleRemoteAreaMode} className={pickCenterMode ? "active" : ""}>
                  {pickCenterMode ? "Cancel remote" : "Remote area"}
                </button>
                <button onClick={resetToPdxArea}>Reset PDX</button>
              </div>
            </section>

            <section className="control-bank">
              <label>
                <span className="kicker">Search</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Flight, reg, hex, type"
                />
              </label>
              <label>
                <span className="kicker">Scan mode</span>
                <select value={scanMode} onChange={(event) => setScanMode(event.target.value)}>
                  {SCAN_MODES.map((mode) => (
                    <option value={mode.value} key={mode.value}>
                      {mode.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="toggle-control">
                <input
                  type="checkbox"
                  checked={hideGroundAircraft}
                  onChange={(event) => setHideGroundAircraft(event.target.checked)}
                />
                <span>Hide ground aircraft</span>
              </label>
              <label>
                <span className="kicker">Radius</span>
                <select
                  value={monitorArea.radiusNm}
                  onChange={(event) => updateCircleRadius(Number(event.target.value))}
                >
                  {RADIUS_OPTIONS.map((radius) => (
                    <option value={radius} key={radius}>
                      {radius} NM
                    </option>
                  ))}
                </select>
              </label>
            </section>

            <section className="radar-selected">
              <span className="kicker amber">Selected aircraft</span>
              {selectedAircraft ? (
                <>
                  <h2>{aircraftLabel(selectedAircraft)}</h2>
                  <p>{aircraftTypeLabel(selectedAircraft)}</p>
                  <p>{formatRoute(selectedAircraft)}</p>
                  <dl>
                    <div>
                      <dt>Altitude</dt>
                      <dd>{formatAlt(selectedAircraft.altitude)}</dd>
                    </div>
                    <div>
                      <dt>Speed</dt>
                      <dd>{formatSpeed(selectedAircraft.groundSpeed)}</dd>
                    </div>
                    <div>
                      <dt>Heading</dt>
                      <dd>{formatHeading(selectedAircraft.track)}</dd>
                    </div>
                    <div>
                      <dt>Seen</dt>
                      <dd>{ageText(selectedAircraft.seen)}</dd>
                    </div>
                  </dl>
                  <div className="button-row split selected-actions">
                    <button
                      onClick={() =>
                        followTarget && aircraftMatchesFollowTarget(selectedAircraft, followTarget)
                          ? stopFollowAircraft()
                          : startFollowAircraft(selectedAircraft)
                      }
                    >
                      {followTarget && aircraftMatchesFollowTarget(selectedAircraft, followTarget)
                        ? "Stop follow"
                        : "Follow aircraft"}
                    </button>
                    <a href={selectedAtc.liveAtcUrl || LIVE_ATC_HOME_URL} target="_blank" rel="noreferrer">
                      Listen on LiveATC
                    </a>
                  </div>
                  <p className="truth-note">
                    ADS-B does not include the exact frequency. Follow Mode shows likely ATC candidates and listening options only.
                  </p>
                  {selectedAircraft.hex && (
                    <a
                      href={`https://globe.adsb.fi/?icao=${selectedAircraft.hex}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in adsb.fi globe
                    </a>
                  )}
                </>
              ) : (
                <p>No aircraft selected.</p>
              )}
            </section>

            <section className="aircraft-list">
              {radarAircraft.slice(0, 80).map((plane) => (
                <button
                  key={plane.id}
                  className={plane.id === selectedAircraft?.id ? "plane-row active" : "plane-row"}
                  onClick={() => selectPlane(plane)}
                >
                  <span className="plane-row-primary">
                    <img className="aircraft-type-icon" src={getAircraftIconPath(plane)} alt="" aria-hidden="true" title={getAircraftIconLabel(plane)} />
                    <span>
                    <b>{aircraftLabel(plane)}</b>
                    <small>{aircraftTypeLabel(plane)}</small>
                    </span>
                  </span>
                  <span className="right">
                    <b>{formatAlt(plane.altitude)}</b>
                    <small>{formatSpeed(plane.groundSpeed)}</small>
                  </span>
                </button>
              ))}
            </section>
          </aside>
        </section>
      )}
      <DisplayPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        mode={displayMode}
        onModeChange={changeDisplayMode}
        cycleViews={displayPrefs.cycleViews}
        onCycleViewsChange={(value) => updateDisplayPrefs({ cycleViews: value })}
        cycleSeconds={displayPrefs.cycleSeconds}
        onCycleSecondsChange={(value) => updateDisplayPrefs({ cycleSeconds: value })}
        cycleFlights={!rotationPaused && !followTarget}
        onCycleFlightsChange={(value) => setRotationPaused(!value)}
        motion={displayPrefs.motion}
        onMotionChange={(value) => updateDisplayPrefs({ motion: value })}
        onStartKiosk={startKiosk}
        fullscreenAvailable={fullscreenSupported()}
        wakeLockState={wakeLockState}
      />
    </main>
  );
}
