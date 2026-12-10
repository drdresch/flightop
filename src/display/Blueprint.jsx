import React from "react";
import { getAircraftIconName } from "../lib/aircraftIcons.js";
import { getAircraftSpecs, lastNumber } from "../lib/aircraftSpecs.js";
import { DataCredit, FeedBadge, NoAircraft, PositionAge, airlineName } from "./shared.jsx";
import { altParts, show, speedParts, trackParts, typeLabel, upper } from "./format.js";

const L = 100; // drawing units for fuselage length
const tan = (deg) => Math.tan((deg * Math.PI) / 180);

const CLASS_GEOMETRY = {
  airliner: { span: 0.9, fw: 9.5, wingY: 38, sweep: 26, root: 20, tip: 6, tailY: 84, tailSpan: 32, tailRoot: 11, tailTip: 4, engines: "wing2" },
  heavy: { span: 0.95, fw: 9, wingY: 37, sweep: 31, root: 22, tip: 6, tailY: 85, tailSpan: 34, tailRoot: 11, tailTip: 4, engines: "wing2" },
  "business-jet": { span: 0.9, fw: 9, wingY: 44, sweep: 24, root: 18, tip: 6, tailY: 88, tailSpan: 28, tailRoot: 9, tailTip: 4, engines: "aft2" },
  turboprop: { span: 1.1, fw: 8.5, wingY: 36, sweep: 3, root: 12, tip: 8, tailY: 86, tailSpan: 30, tailRoot: 10, tailTip: 6, engines: "prop2" },
  "small-prop": { span: 1.33, fw: 13, wingY: 30, sweep: 0, root: 17, tip: 13, tailY: 86, tailSpan: 42, tailRoot: 11, tailTip: 9, engines: "nose" },
  "military-jet": { span: 0.62, fw: 10, wingY: 46, sweep: 40, root: 34, tip: 6, tailY: 84, tailSpan: 34, tailRoot: 12, tailTip: 5, engines: "none" },
  unknown: { span: 0.9, fw: 9.5, wingY: 38, sweep: 24, root: 19, tip: 6, tailY: 84, tailSpan: 32, tailRoot: 11, tailTip: 4, engines: "wing2" },
};

function mirror(points) {
  const right = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`);
  const left = points
    .slice()
    .reverse()
    .map(([x, y]) => `${(-x).toFixed(2)},${y.toFixed(2)}`);
  return `M${right.join(" L")} L${left.join(" L")} Z`;
}

function surface(fw, y, halfSpan, sweep, root, tip) {
  const x0 = fw / 2;
  const tipLE = y + (halfSpan - x0) * tan(sweep);
  return [
    [x0, y],
    [halfSpan, tipLE],
    [halfSpan, tipLE + tip],
    [x0, y + root],
  ];
}

function surfaceMirror(fw, y, halfSpan, sweep, root, tip) {
  const pts = surface(fw, y, halfSpan, sweep, root, tip);
  return [
    `M${pts.map(([x, yy]) => `${x.toFixed(2)},${yy.toFixed(2)}`).join(" L")} Z`,
    `M${pts.map(([x, yy]) => `${(-x).toFixed(2)},${yy.toFixed(2)}`).join(" L")} Z`,
  ];
}

function Planform({ kind, spanRatio, fourEngines }) {
  if (kind === "helicopter") {
    return (
      <g className="bp-lines">
        <circle cx={0} cy={36} r={46} className="bp-dash" />
        <path d="M-9 20 C-9 6 9 6 9 20 L9 52 C9 60 -9 60 -9 52 Z" />
        <path d="M-2.5 56 L-2 98 L2 98 L2.5 56" />
        <path d="M-10 92 L10 92 L10 96 L-10 96 Z" />
        <path d="M-46 36 L46 36 M0 -10 L0 82" className="bp-thin" />
        <circle cx={0} cy={36} r={3} />
      </g>
    );
  }
  const g = CLASS_GEOMETRY[kind] || CLASS_GEOMETRY.unknown;
  const halfSpan = ((spanRatio || g.span) * L) / 2;
  const fw = g.fw;
  const fuselage = mirror([
    [0, 0],
    [fw * 0.28, 1.4],
    [fw * 0.44, 4],
    [fw * 0.5, 11],
    [fw * 0.5, 74],
    [fw * 0.34, 92],
    [fw * 0.1, 100],
    [0, 100],
  ]);
  const wing = surfaceMirror(fw, g.wingY, halfSpan, g.sweep, g.root, g.tip);
  const tail = surfaceMirror(fw * 0.4, g.tailY, g.tailSpan / 2, g.sweep + 6, g.tailRoot, g.tailTip);
  const engines = [];
  const leAt = (x) => g.wingY + (x - fw / 2) * tan(g.sweep);
  if (g.engines === "wing2") {
    const stations = fourEngines ? [0.36, 0.64] : [0.34];
    stations.forEach((s) => {
      const x = halfSpan * s + fw * 0.3;
      const y = leAt(x) - 7;
      [x, -x].forEach((xx, i) => engines.push(<rect key={`${s}-${i}`} x={xx - 2.6} y={y} width={5.2} height={13} rx={2} />));
    });
  } else if (g.engines === "aft2") {
    [1, -1].forEach((side) => engines.push(<rect key={side} x={side * (fw / 2 + 2.6) - 2.6} y={70} width={5.2} height={12} rx={2} />));
  } else if (g.engines === "prop2") {
    const x = halfSpan * 0.32 + fw * 0.3;
    [x, -x].forEach((xx, i) => {
      engines.push(<rect key={`n${i}`} x={xx - 2.4} y={g.wingY - 8} width={4.8} height={18} rx={2} />);
      engines.push(<line key={`p${i}`} x1={xx - 9} y1={g.wingY - 9} x2={xx + 9} y2={g.wingY - 9} className="bp-prop" />);
    });
  } else if (g.engines === "nose") {
    engines.push(<line key="prop" x1={-9} y1={-2} x2={9} y2={-2} className="bp-prop" />);
  }
  return (
    <g className="bp-lines">
      <path d={wing[0]} />
      <path d={wing[1]} />
      <path d={tail[0]} />
      <path d={tail[1]} />
      <path d={fuselage} className="bp-fuselage" />
      {engines}
      <path d={`M0 -6 L0 106`} className="bp-thin bp-dash" />
      <path d={`M${-halfSpan - 4} ${g.wingY + g.root * 0.4} L${halfSpan + 4} ${g.wingY + g.root * 0.4}`} className="bp-thin bp-dash" />
      {Array.from({ length: 14 }).map((_, i) => (
        <line key={i} x1={-fw * 0.22} x2={fw * 0.22} y1={14 + i * 4.2} y2={14 + i * 4.2} className="bp-thin" />
      ))}
    </g>
  );
}

export default function BlueprintView({ plane, context, monitorArea, feedState, followTarget }) {
  const specs = getAircraftSpecs(plane);
  const kind = plane ? getAircraftIconName(plane) : "unknown";
  const spanM = specs ? lastNumber(specs.spanM) : null;
  const lengthM = specs ? Number(specs.lengthM) : null;
  const spanRatio = spanM && lengthM ? spanM / lengthM : null;
  const geometry = CLASS_GEOMETRY[kind] || CLASS_GEOMETRY.unknown;
  const half = kind === "helicopter" ? 50 : ((spanRatio || geometry.span) * L) / 2;
  const fourEngines = Boolean(specs && /^4/.test(specs.engines));
  const vb = `${-half - 22} -34 ${half * 2 + 64} 158`;
  const generic = !specs;

  return (
    <section className="dm-stage dm-blueprint" aria-label="Blueprint display">
      <header className="bp-head">
        <span>FLIGHT OP · TECHNICAL SHEET</span>
        <FeedBadge feedState={feedState} />
      </header>
      {!plane ? (
        <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="bp-empty" />
      ) : (
        <div className="bp-body">
          <div className="bp-drawing">
            <svg viewBox={vb} role="img" aria-label={`${generic ? "Generic" : specs.name} plan view outline`}>
              <Planform kind={kind} spanRatio={spanRatio} fourEngines={fourEngines} />
              {kind !== "helicopter" && (
                <g className="bp-dim">
                  <line x1={-half} y1={-20} x2={half} y2={-20} />
                  <line x1={-half} y1={-26} x2={-half} y2={-14} />
                  <line x1={half} y1={-26} x2={half} y2={-14} />
                  <text x={0} y={-24} textAnchor="middle">{spanM ? `SPAN ${specs.spanM} m` : "SPAN — NOT ON FILE"}</text>
                  <line x1={half + 14} y1={0} x2={half + 14} y2={100} />
                  <line x1={half + 8} y1={0} x2={half + 20} y2={0} />
                  <line x1={half + 8} y1={100} x2={half + 20} y2={100} />
                  <text x={half + 18} y={50} transform={`rotate(90 ${half + 18} 50)`} textAnchor="middle">{lengthM ? `LENGTH ${specs.lengthM} m` : "LENGTH — NOT ON FILE"}</text>
                </g>
              )}
            </svg>
            <span className="bp-caption">
              {generic
                ? `Generic ${kind.replace("-", " ")} outline · not to scale for this type`
                : "Proportions from published span and length · original Flight Op drawing"}
            </span>
          </div>
          <aside className="bp-titleblock">
            <div className="bp-tb-main">
              <span>Model</span>
              <strong>{specs ? specs.name : typeLabel(plane) || "Type not in feed"}</strong>
            </div>
            <dl>
              <div><dt>Type code</dt><dd>{plane.typeCode || "N/A"}</dd></div>
              <div><dt>Registration</dt><dd>{plane.registration || "N/A"}</dd></div>
              <div><dt>Flight</dt><dd>{plane.callsign || "N/A"}</dd></div>
              <div><dt>ICAO hex</dt><dd>{upper(plane.hex) || "N/A"}</dd></div>
              <div><dt>Operator</dt><dd>{airlineName(plane) || "N/A"}</dd></div>
              <div><dt>Engines</dt><dd>{specs ? specs.engines : "Not on file"}</dd></div>
              <div><dt>Length</dt><dd>{specs ? `${specs.lengthM} m` : "Not on file"}</dd></div>
              <div><dt>Wingspan</dt><dd>{specs ? `${specs.spanM} m` : "Not on file"}</dd></div>
            </dl>
            <div className="bp-live">
              <span>Live</span>
              <b>ALT {show(altParts(plane), "N/A")}{altParts(plane).value && altParts(plane).value !== "GND" ? " ft" : ""}</b>
              <b>GS {show(speedParts(plane), "N/A")}{speedParts(plane).value ? " kt" : ""}</b>
              <b>TRK {show(trackParts(plane), "N/A")}{trackParts(plane).unit}</b>
            </div>
            <p className="bp-note">
              {context.place ? `${plane.isOnGround ? "At" : "Over"} ${context.place}. ` : ""}
              Specs are published base-variant figures; individual airframes may differ.
            </p>
            <div className="bp-sheet">
              <span>Sheet 1/1</span>
              <PositionAge plane={plane} />
              <DataCredit />
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
