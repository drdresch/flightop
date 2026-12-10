// Shared, display-oriented formatting for the Flight Op display modes.
// Every helper returns null / a clearly-labelled placeholder when the live feed
// does not provide a value. Nothing here invents data.

const DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

export function num(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function compass(degrees) {
  const n = num(degrees);
  if (n == null) return "";
  return DIRS[Math.round((((n % 360) + 360) % 360) / 22.5) % 16];
}

export function flightId(plane) {
  if (!plane) return "";
  return (plane.callsign || plane.registration || plane.hex || "UNKNOWN").toUpperCase();
}

export function secondaryId(plane) {
  if (!plane) return "";
  const callsign = (plane.callsign || "").toUpperCase();
  const reg = (plane.registration || "").toUpperCase();
  if (callsign && reg && callsign !== reg) return reg;
  if (!callsign && !reg) return "";
  return plane.hex ? `HEX ${plane.hex.toUpperCase()}` : "";
}

export function typeLabel(plane) {
  return plane?.description || plane?.typeCode || "";
}

export function altitudeFt(plane) {
  if (!plane) return null;
  if (plane.altitude === "ground") return 0;
  return num(plane.altitude);
}

/** { value, unit } pairs for large readouts. value === null means "no data". */
export function altParts(plane) {
  if (!plane) return { value: null, unit: "ft" };
  if (plane.altitude === "ground") return { value: "GND", unit: "" };
  const a = num(plane.altitude);
  return { value: a == null ? null : Math.round(a).toLocaleString("en-US"), unit: "ft" };
}

export function speedParts(plane) {
  const s = num(plane?.groundSpeed);
  return { value: s == null ? null : String(Math.round(s)), unit: "kt" };
}

export function trackParts(plane) {
  const t = num(plane?.track);
  return {
    value: t == null ? null : String(Math.round(t) % 360).padStart(3, "0"),
    unit: t == null ? "" : `° ${compass(t)}`,
  };
}

export function rateParts(plane) {
  const r = num(plane?.verticalRate);
  if (r == null) return { value: null, unit: "fpm" };
  const rounded = Math.round(r / 10) * 10;
  return { value: `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("en-US")}`, unit: "fpm" };
}

export function distanceParts(plane, monitorArea) {
  // In Follow mode the watch area is centred on the aircraft itself, so a
  // distance would be meaningless (always ~0).
  if (!plane || monitorArea?.source === "follow") return { value: null, unit: "NM", ref: "" };
  const d = num(plane.distanceNm);
  return {
    value: d == null ? null : d < 10 ? d.toFixed(1) : String(Math.round(d)),
    unit: "NM",
    ref: d == null ? "" : `${compass(plane.bearingFromCenter)} of ${areaCode(monitorArea)}`.trim(),
  };
}

export function areaCode(monitorArea) {
  return (monitorArea?.shortLabel || monitorArea?.label || "AREA").toUpperCase();
}

export function phaseLabel(plane) {
  if (!plane) return "";
  if (plane.altitude === "ground" || plane.isOnGround) return "ON GROUND";
  const r = num(plane.verticalRate);
  if (r == null) return "";
  if (r > 250) return "CLIMBING";
  if (r < -250) return "DESCENDING";
  return "LEVEL";
}

export function show(parts, missing = "—") {
  return parts.value == null ? missing : parts.value;
}

export function positionAgeSeconds(plane) {
  const s = num(plane?.seen);
  return s == null ? null : s;
}

export function nearestAircraft(list) {
  let best = null;
  for (const plane of list || []) {
    const d = num(plane.distanceNm);
    if (d == null) continue;
    if (!best || d < best.d) best = { d, plane };
  }
  return best ? best.plane : null;
}

export function upper(value) {
  return value == null ? "" : String(value).toUpperCase();
}
