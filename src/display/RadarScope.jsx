import React, { useMemo } from "react";
import { DataCredit, FeedBadge, PositionAge, airlineName } from "./shared.jsx";
import { altParts, areaCode, compass, flightId, nearestAircraft, num, phaseLabel, show, speedParts, trackParts, typeLabel } from "./format.js";

const R = 470; // scope radius in SVG units
const EARTH_NM = 3440.065;
const toRad = (d) => (d * Math.PI) / 180;

/** Great-circle distance (NM) and initial bearing from the scope centre. */
function polar(center, plane) {
  const lat1 = toRad(center.lat);
  const lat2 = toRad(plane.lat);
  const dLat = lat2 - lat1;
  const dLon = toRad(plane.lon - center.lon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const dist = 2 * EARTH_NM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return { dist, bearing };
}

function ringStep(range) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100];
  for (const step of steps) if (range / step <= 5) return step;
  return 100;
}

function rangeFor(area) {
  const r = num(area && (area.type === "circle" ? area.radiusNm : area.fetchRadiusNm || area.radiusNm));
  return r && r > 0 ? r : 120;
}

function altTag(plane) {
  if (plane.altitude === "ground") return "GND";
  const a = num(plane.altitude);
  if (a == null) return "---";
  return String(Math.round(a / 100)).padStart(3, "0");
}

function trendGlyph(plane) {
  const r = num(plane.verticalRate);
  if (r == null) return "";
  if (r > 250) return "↑";
  if (r < -250) return "↓";
  return "";
}

export default function RadarScopeView({ aircraft, plane, monitorArea, feedState, onSelectPlane }) {
  const range = rangeFor(monitorArea);
  const step = ringStep(range);
  const scale = R / range;
  const center = monitorArea.center;
  const nearest = nearestAircraft(aircraft);

  const blips = useMemo(() => {
    return (aircraft || [])
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon))
      .map((p) => {
        const { dist, bearing } = polar(center, p);
        const rad = toRad(bearing);
        return { plane: p, dist, bearing, x: Math.sin(rad) * dist * scale, y: -Math.cos(rad) * dist * scale };
      })
      .filter((b) => b.dist <= range * 1.04)
      .sort((a, b) => a.dist - b.dist);
  }, [aircraft, center, range, scale]);

  // Greedy label placement: selected first, then nearest-first. A label is only
  // drawn where it does not overlap another label, so the scope stays legible.
  const labelPlacement = useMemo(() => {
    const placed = [];
    const result = new Map();
    const order = blips.slice().sort((a, b) => {
      const aSel = plane && a.plane.id === plane.id ? -1 : 0;
      const bSel = plane && b.plane.id === plane.id ? -1 : 0;
      return aSel - bSel || a.dist - b.dist;
    });
    const offsets = [
      [18, -8, "start"],
      [18, 30, "start"],
      [-18, -8, "end"],
      [-18, 30, "end"],
    ];
    for (const b of order) {
      if (result.size >= 14) break;
      const width = Math.max(flightId(b.plane).length, 8) * 12 + 6;
      for (const [dx, dy, anchor] of offsets) {
        const x0 = anchor === "start" ? b.x + dx : b.x + dx - width;
        const box = { x0, x1: x0 + width, y0: b.y + dy - 20, y1: b.y + dy + 30 };
        if (box.x0 < -R - 40 || box.x1 > R + 40) continue;
        const hit = placed.some((p) => !(box.x1 < p.x0 || box.x0 > p.x1 || box.y1 < p.y0 || box.y0 > p.y1));
        if (!hit) {
          placed.push(box);
          result.set(b.plane.id, { dx, dy, anchor });
          break;
        }
      }
    }
    return result;
  }, [blips, plane]);
  const rings = [];
  for (let d = step; d < range - step * 0.2; d += step) rings.push(d);
  const selectedBlip = plane ? blips.find((b) => b.plane.id === plane.id) : null;
  const outOfScope = plane && !selectedBlip;
  const scaleBarNm = step;
  const scaleBarPx = step * scale;

  return (
    <section className="dm-stage dm-radar" aria-label="Radar scope display">
      <div className="rd-scope-wrap">
        <svg className="rd-scope" viewBox="-520 -520 1040 1040" role="img" aria-label={`Radar scope centred on ${monitorArea.label}, ${Math.round(range)} nautical mile range, ${blips.length} aircraft`}>
          <circle r={R} className="rd-face" />
          {rings.map((d) => (
            <g key={d}>
              <circle r={d * scale} className="rd-ring" />
              <text x={Math.sin(toRad(152)) * d * scale + 6} y={-Math.cos(toRad(152)) * d * scale + 18} className="rd-ring-label">{d} NM</text>
            </g>
          ))}
          <circle r={R} className="rd-ring rd-ring-outer" />
          <text x={Math.sin(toRad(152)) * R + 8} y={-Math.cos(toRad(152)) * R + 20} className="rd-ring-label">{Math.round(range)} NM</text>
          {Array.from({ length: 36 }).map((_, i) => {
            const a = toRad(i * 10);
            const inner = i % 3 === 0 ? R - 22 : R - 10;
            return <line key={i} x1={Math.sin(a) * inner} y1={-Math.cos(a) * inner} x2={Math.sin(a) * R} y2={-Math.cos(a) * R} className="rd-tick" />;
          })}
          {["N", "E", "S", "W"].map((c, i) => {
            const a = toRad(i * 90);
            return <text key={c} x={Math.sin(a) * (R + 26)} y={-Math.cos(a) * (R + 26) + 8} className="rd-cardinal" textAnchor="middle">{c}</text>;
          })}
          <line x1={-R} y1={0} x2={R} y2={0} className="rd-axis" />
          <line x1={0} y1={-R} x2={0} y2={R} className="rd-axis" />
          <g className="rd-sweep" aria-hidden="true">
            <path d={`M0 0 L0 ${-R} A${R} ${R} 0 0 1 ${Math.sin(toRad(28)) * R} ${-Math.cos(toRad(28)) * R} Z`} />
          </g>
          <g className="rd-center" aria-hidden="true">
            <path d="M-9 0 H9 M0 -9 V9" />
            <text x={12} y={22}>{areaCode(monitorArea)}</text>
          </g>

          {blips.map((b) => {
            const p = b.plane;
            const selected = plane && p.id === plane.id;
            const isNearest = nearest && p.id === nearest.id;
            const track = num(p.track);
            const gs = num(p.groundSpeed);
            // Projected 2-minute vector along the current ground track.
            const vectorNm = gs != null && track != null && !p.isOnGround ? (gs / 60) * 2 : 0;
            const vx = track != null ? Math.sin(toRad(track)) * vectorNm * scale : 0;
            const vy = track != null ? -Math.cos(toRad(track)) * vectorNm * scale : 0;
            const emergency = p.emergency || ["7500", "7600", "7700"].includes(p.squawk);
            const cls = `rd-blip ${selected ? "is-selected" : ""} ${isNearest ? "is-nearest" : ""} ${emergency ? "is-emergency" : ""} ${p.isOnGround ? "is-ground" : ""}`;
            const label = labelPlacement.get(p.id);
            return (
              <g
                key={p.id}
                className={cls}
                transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)})`}
                role="button"
                tabIndex={0}
                aria-label={`${flightId(p)}, ${Math.round(b.dist)} nautical miles ${compass(b.bearing)}, ${altParts(p).value || "altitude unknown"} feet${isNearest ? ", nearest" : ""}`}
                onClick={() => onSelectPlane(p)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectPlane(p);
                  }
                }}
              >
                {vectorNm > 0 && <line x1={0} y1={0} x2={vx.toFixed(1)} y2={vy.toFixed(1)} className="rd-vector" />}
                <circle r={24} className="rd-hit" />
                {selected && <rect x={-15} y={-15} width={30} height={30} className="rd-select-box" />}
                {isNearest && !selected && <circle r={15} className="rd-nearest-ring" />}
                {track != null ? (
                  <path d="M0 -10 L6 8 L0 4 L-6 8 Z" transform={`rotate(${track})`} className="rd-glyph" />
                ) : (
                  <rect x={-5} y={-5} width={10} height={10} className="rd-glyph" />
                )}
                {label && (
                  <g className="rd-tag" transform={`translate(${label.dx} ${label.dy})`} textAnchor={label.anchor}>
                    <text y={0} className="rd-tag-id">{flightId(p)}</text>
                    <text y={24} className="rd-tag-data">
                      {altTag(p)}{trendGlyph(p)} {gs == null ? "---" : Math.round(gs)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
          <g className="rd-scale" transform={`translate(${-R} ${R + 34})`}>
            <line x1={0} y1={0} x2={scaleBarPx} y2={0} />
            <line x1={0} y1={-8} x2={0} y2={8} />
            <line x1={scaleBarPx} y1={-8} x2={scaleBarPx} y2={8} />
            <text x={scaleBarPx + 12} y={7}>{scaleBarNm} NM</text>
          </g>
        </svg>
      </div>

      <aside className="rd-panel">
        <header>
          <span className="rd-title">FLIGHT OP / SCOPE</span>
          <FeedBadge feedState={feedState} />
        </header>
        <p className="rd-meta">
          Centre {areaCode(monitorArea)} {center.lat.toFixed(3)}, {center.lon.toFixed(3)} · Range {Math.round(range)} NM · Rings {step} NM · North up
          <br />
          {blips.length} aircraft plotted
        </p>
        {plane ? (
          <div className="rd-selected">
            <span className="rd-k">{nearest && plane.id === nearest.id ? "Selected · nearest" : "Selected"}</span>
            <strong>{flightId(plane)}</strong>
            <span>{airlineName(plane) || "Operator not in feed"} · {typeLabel(plane) || "Type not in feed"}</span>
            <dl>
              <div><dt>ALT</dt><dd>{show(altParts(plane), "N/A")} {altParts(plane).value == null ? "" : "ft"}</dd></div>
              <div><dt>GS</dt><dd>{show(speedParts(plane), "N/A")} {speedParts(plane).value == null ? "" : "kt"}</dd></div>
              <div><dt>TRK</dt><dd>{show(trackParts(plane), "N/A")}{trackParts(plane).unit}</dd></div>
              <div><dt>RNG</dt><dd>{selectedBlip ? `${selectedBlip.dist.toFixed(1)} NM ${compass(selectedBlip.bearing)}` : "Outside scope"}</dd></div>
            </dl>
            <span className="rd-phase">{phaseLabel(plane)}</span>
            <PositionAge plane={plane} />
            {outOfScope && <span className="dm-missing">Selected aircraft is outside the plotted range.</span>}
          </div>
        ) : (
          <div className="rd-selected"><strong>NO TARGET</strong><span>No aircraft selected.</span></div>
        )}
        {nearest && (!plane || nearest.id !== plane.id) && (
          <button className="rd-nearest-btn" onClick={() => onSelectPlane(nearest)}>
            Nearest: {flightId(nearest)} · {num(nearest.distanceNm) == null ? "" : `${Math.round(nearest.distanceNm)} NM`}
          </button>
        )}
        <ul className="rd-legend">
          <li><i className="lg-sel" /> Selected aircraft</li>
          <li><i className="lg-near" /> Nearest to centre</li>
          <li><i className="lg-vec" /> 2-min projection on current track (not a flight plan)</li>
          <li><span>340↑ 450</span> = altitude in hundreds of ft, trend, ground speed kt</li>
        </ul>
        {!blips.length && <p className="rd-meta">No aircraft inside the scope range in the latest update.</p>}
        <DataCredit />
      </aside>
    </section>
  );
}
