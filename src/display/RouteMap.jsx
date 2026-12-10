import React, { useEffect, useRef } from "react";
import { DataCredit, FeedBadge, NoAircraft, PositionAge, airlineName } from "./shared.jsx";
import { altParts, distanceParts, flightId, num, phaseLabel, show, speedParts, trackParts, typeLabel } from "./format.js";

const NM_TO_M = 1852;

function planeIcon(L, plane, selected) {
  const size = selected ? 40 : 22;
  const track = num(plane.track) || 0;
  const cls = selected ? "rm-plane is-selected" : "rm-plane";
  return L.divIcon({
    className: cls,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<svg width="${size}" height="${size}" viewBox="0 0 32 32" style="transform:rotate(${track}deg)"><path d="M16 2.2c-1 0-1.8.8-1.8 1.8v8.2L5.1 17v2.6l9.1-2.8v6.4l-3.2 2.2V28l5-1.5 5 1.5v-2.6l-3.2-2.2v-6.4l9.1 2.8V17l-9.1-4.8V4c0-1-.8-1.8-1.8-1.8Z"/></svg>`,
  });
}

function destinationPoint(lat, lon, bearingDeg, distanceNm) {
  const R = 3440.065;
  const d = distanceNm / R;
  const b = (bearingDeg * Math.PI) / 180;
  const p1 = (lat * Math.PI) / 180;
  const l1 = (lon * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [(p2 * 180) / Math.PI, (l2 * 180) / Math.PI];
}

function greatCircle(a, b, steps = 48) {
  const toR = Math.PI / 180;
  const lat1 = a.lat * toR;
  const lon1 = a.lon * toR;
  const lat2 = b.lat * toR;
  const lon2 = b.lon * toR;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2));
  if (!d) return [[a.lat, a.lon]];
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    pts.push([Math.atan2(z, Math.sqrt(x * x + y * y)) / toR, Math.atan2(y, x) / toR]);
  }
  return pts;
}

export default function RouteMapView({ aircraft, plane, context, monitorArea, feedState, followTarget, onSelectPlane }) {
  const node = useRef(null);
  const mapRef = useRef(null);
  const layers = useRef({});
  const onSelectRef = useRef(onSelectPlane);
  onSelectRef.current = onSelectPlane;
  const leafletAvailable = typeof window !== "undefined" && Boolean(window.L);

  useEffect(() => {
    const L = window.L;
    if (!L || !node.current || mapRef.current) return undefined;
    const map = L.map(node.current, {
      attributionControl: true,
      zoomControl: false,
      fadeAnimation: false,
      zoomAnimation: false,
      markerZoomAnimation: false,
    }).setView([monitorArea.center.lat, monitorArea.center.lon], 8);
    L.control.zoom({ position: "topright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
    layers.current = {
      area: L.layerGroup().addTo(map),
      route: L.layerGroup().addTo(map),
      traffic: L.layerGroup().addTo(map),
      selected: L.layerGroup().addTo(map),
    };
    mapRef.current = map;
    const onResize = () => map.invalidateSize({ animate: false, pan: false });
    window.addEventListener("resize", onResize);
    window.setTimeout(onResize, 60);
    return () => {
      window.removeEventListener("resize", onResize);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Watch area outline.
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;
    const group = layers.current.area;
    group.clearLayers();
    const style = { color: "#f0ad3d", weight: 1.5, opacity: 0.8, fill: false, dashArray: "6 6" };
    if (monitorArea.type === "polygon" && monitorArea.points && monitorArea.points.length > 2) {
      L.polygon(monitorArea.points.map((p) => [p.lat, p.lon]), style).addTo(group);
    } else if (monitorArea.type === "rectangle" && monitorArea.bounds) {
      const b = monitorArea.bounds;
      L.rectangle([[b.south, b.west], [b.north, b.east]], style).addTo(group);
    } else if (monitorArea.source !== "follow") {
      L.circle([monitorArea.center.lat, monitorArea.center.lon], { ...style, radius: (monitorArea.radiusNm || 20) * NM_TO_M }).addTo(group);
    }
  }, [monitorArea]);

  // Traffic + selected aircraft.
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;
    const traffic = layers.current.traffic;
    const sel = layers.current.selected;
    traffic.clearLayers();
    sel.clearLayers();
    (aircraft || []).forEach((p) => {
      if (plane && p.id === plane.id) return;
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
      const marker = L.marker([p.lat, p.lon], { icon: planeIcon(L, p, false), keyboard: false, title: flightId(p) });
      marker.on("click", () => onSelectRef.current && onSelectRef.current(p));
      marker.addTo(traffic);
    });
    if (plane && Number.isFinite(plane.lat) && Number.isFinite(plane.lon)) {
      const track = num(plane.track);
      const gs = num(plane.groundSpeed);
      if (track != null && gs != null && !plane.isOnGround) {
        const end = destinationPoint(plane.lat, plane.lon, track, (gs / 60) * 5);
        L.polyline([[plane.lat, plane.lon], end], { color: "#ffffff", weight: 2, opacity: 0.85, dashArray: "2 6" }).addTo(sel);
      }
      L.marker([plane.lat, plane.lon], { icon: planeIcon(L, plane, true), title: flightId(plane), zIndexOffset: 1000 }).addTo(sel);
    }
  }, [aircraft, plane]);

  // Keep the selected aircraft in view without fighting the user's zoom.
  const selectedId = plane ? plane.id : null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !plane || !Number.isFinite(plane.lat)) return;
    const zoom = Math.max(map.getZoom(), 8);
    map.setView([plane.lat, plane.lon], zoom, { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !plane || !Number.isFinite(plane.lat)) return;
    const point = map.latLngToContainerPoint([plane.lat, plane.lon]);
    const size = map.getSize();
    if (point.x < size.x * 0.15 || point.x > size.x * 0.85 || point.y < size.y * 0.15 || point.y > size.y * 0.85) {
      map.panTo([plane.lat, plane.lon], { animate: false });
    }
  }, [plane]);

  // Route reference (only when both airport coordinates are actually known).
  const route = context.route;
  const origin = route && route.originPosition;
  const destination = route && route.destinationPosition;
  const hasRouteGeometry = Boolean(origin && destination && Number.isFinite(origin.lat) && Number.isFinite(destination.lat));
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;
    const group = layers.current.route;
    group.clearLayers();
    if (!hasRouteGeometry) return;
    L.polyline(greatCircle(origin, destination), { color: "#9fd6ff", weight: 1.5, opacity: 0.7, dashArray: "1 8" }).addTo(group);
    L.circleMarker([origin.lat, origin.lon], { radius: 5, color: "#9fd6ff" }).bindTooltip(route.origin || "Origin").addTo(group);
    L.circleMarker([destination.lat, destination.lon], { radius: 5, color: "#9fd6ff" }).bindTooltip(route.destination || "Destination").addTo(group);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRouteGeometry, origin && origin.lat, destination && destination.lat]);

  const dist = distanceParts(plane, monitorArea);

  return (
    <section className="dm-stage dm-map" aria-label="Live map display">
      <div className="rm-map" ref={node} aria-label="Map of live aircraft positions" />
      {!leafletAvailable && <div className="rm-nomap">Map library unavailable. Position data is still shown below.</div>}
      <div className="rm-card">
        <header>
          <span className="rm-brand">FLIGHT OP / LIVE MAP</span>
          <FeedBadge feedState={feedState} />
        </header>
        {plane ? (
          <>
            <strong className="rm-id">{flightId(plane)}</strong>
            <span className="rm-sub">{airlineName(plane) || "Operator not in feed"} · {typeLabel(plane) || "Type not in feed"}</span>
            <span className="rm-place">{context.place ? `${plane.isOnGround ? "At" : "Over"} ${context.place}` : `${plane.lat.toFixed(3)}, ${plane.lon.toFixed(3)}`}</span>
            <dl>
              <div><dt>ALT</dt><dd>{show(altParts(plane), "N/A")}{altParts(plane).value && altParts(plane).value !== "GND" ? " ft" : ""}</dd></div>
              <div><dt>GS</dt><dd>{show(speedParts(plane), "N/A")}{speedParts(plane).value ? " kt" : ""}</dd></div>
              <div><dt>TRK</dt><dd>{show(trackParts(plane), "N/A")}{trackParts(plane).unit}</dd></div>
              <div><dt>DIST</dt><dd>{dist.value == null ? "N/A" : `${dist.value} NM ${dist.ref}`}</dd></div>
            </dl>
            <span className="rm-phase">{phaseLabel(plane)}</span>
            <p className="rm-note">
              {hasRouteGeometry
                ? "Dotted blue arc: great-circle reference between the reported airports. It is not the actual flight path."
                : "Origin/destination are not in the live feed, so no route is drawn."}{" "}
              White dashes: 5-minute projection on the current track.
            </p>
            <PositionAge plane={plane} />
          </>
        ) : (
          <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="rm-empty" />
        )}
        <DataCredit />
      </div>
    </section>
  );
}
