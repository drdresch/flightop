import React from "react";
import { DataCredit, FeedBadge, NoAircraft, PositionAge, airlineName } from "./shared.jsx";
import { altitudeFt, compass, distanceParts, flightId, num, phaseLabel, secondaryId, typeLabel } from "./format.js";

const toRad = (d) => (d * Math.PI) / 180;

function polar(r, deg) {
  return [Math.sin(toRad(deg)) * r, -Math.cos(toRad(deg)) * r];
}

function Tick({ deg, inner, outer, className }) {
  const [x1, y1] = polar(inner, deg);
  const [x2, y2] = polar(outer, deg);
  return <line x1={x1} y1={y1} x2={x2} y2={y2} className={className} />;
}

function DialLabel({ deg, r, children, className = "ck-num" }) {
  const [x, y] = polar(r, deg);
  return (
    <text x={x} y={y + 6} textAnchor="middle" className={className}>
      {children}
    </text>
  );
}

function OffFlag({ show }) {
  if (!show) return null;
  return (
    <g className="ck-off" aria-hidden="true">
      <rect x={-34} y={22} width={68} height={22} />
      <text x={0} y={38} textAnchor="middle">NO DATA</text>
    </g>
  );
}

function Needle({ deg, length = 78, tail = 14, width = 5, className = "ck-needle" }) {
  return (
    <g className={`ck-needle-g ${className}`} style={{ transform: `rotate(${deg}deg)` }}>
      <path d={`M${-width / 2} ${tail} L${-width / 2} ${-length + 10} L0 ${-length} L${width / 2} ${-length + 10} L${width / 2} ${tail} Z`} />
    </g>
  );
}

function Gauge({ title, subtitle, readout, children, missing }) {
  return (
    <figure className={`ck-gauge ${missing ? "is-missing" : ""}`}>
      <svg viewBox="-110 -110 220 220" role="img" aria-label={`${title}: ${missing ? "no data" : readout}`}>
        <circle r={106} className="ck-bezel" />
        <circle r={96} className="ck-face" />
        {children}
        <circle r={7} className="ck-hub" />
      </svg>
      <figcaption>
        <strong>{title}</strong>
        <span className="ck-readout">{missing ? "NO DATA" : readout}</span>
        <small>{subtitle}</small>
      </figcaption>
    </figure>
  );
}

function SpeedGauge({ gs }) {
  const max = 600;
  const start = -150;
  const sweep = 300;
  const value = gs == null ? 0 : Math.min(max, Math.max(0, gs));
  const deg = start + (value / max) * sweep;
  const ticks = [];
  for (let v = 0; v <= max; v += 20) {
    const d = start + (v / max) * sweep;
    ticks.push(<Tick key={v} deg={d} inner={v % 100 === 0 ? 76 : 84} outer={94} className={v % 100 === 0 ? "ck-tick-major" : "ck-tick"} />);
  }
  const labels = [];
  for (let v = 0; v <= max; v += 100) labels.push(<DialLabel key={v} deg={start + (v / max) * sweep} r={62}>{v}</DialLabel>);
  return (
    <Gauge
      title="Ground speed"
      subtitle={gs != null && gs > max ? `Off scale (dial 0–${max} kt)` : "Knots over the ground · not airspeed"}
      readout={gs == null ? "" : `${Math.round(gs)} kt`}
      missing={gs == null}
    >
      {ticks}
      {labels}
      <text y={34} textAnchor="middle" className="ck-unit">KNOTS</text>
      <text y={48} textAnchor="middle" className="ck-unit-sm">GND SPD</text>
      <Needle deg={deg} />
      <OffFlag show={gs == null} />
    </Gauge>
  );
}

function Altimeter({ alt, ground }) {
  const value = alt == null ? 0 : Math.max(0, alt);
  const hundredsDeg = ((value % 1000) / 1000) * 360;
  const thousandsDeg = ((value % 10000) / 10000) * 360;
  const tenThousandsDeg = ((value % 100000) / 100000) * 360;
  const ticks = [];
  for (let i = 0; i < 50; i += 1) {
    ticks.push(<Tick key={i} deg={i * 7.2} inner={i % 5 === 0 ? 78 : 86} outer={94} className={i % 5 === 0 ? "ck-tick-major" : "ck-tick"} />);
  }
  return (
    <Gauge
      title="Altitude"
      subtitle={ground ? "On ground (feed reports surface)" : "Feet · barometric, as broadcast"}
      readout={alt == null ? "" : ground ? "GROUND" : `${Math.round(alt).toLocaleString("en-US")} ft`}
      missing={alt == null}
    >
      {ticks}
      {Array.from({ length: 10 }).map((_, i) => (
        <DialLabel key={i} deg={i * 36} r={64}>{i}</DialLabel>
      ))}
      <g className="ck-drum">
        <rect x={-36} y={14} width={72} height={24} rx={2} />
        <text x={0} y={32} textAnchor="middle">{alt == null ? "-----" : String(Math.round(value)).padStart(5, "0")}</text>
      </g>
      <text y={-26} textAnchor="middle" className="ck-unit">ALT</text>
      <text y={-12} textAnchor="middle" className="ck-unit-sm">100 FT</text>
      <Needle deg={tenThousandsDeg} length={88} tail={0} width={2} className="ck-needle-thin" />
      <Needle deg={thousandsDeg} length={50} tail={10} width={9} className="ck-needle-short" />
      <Needle deg={hundredsDeg} length={82} tail={16} width={5} />
      <OffFlag show={alt == null} />
    </Gauge>
  );
}

function HeadingIndicator({ track }) {
  const card = track == null ? 0 : -track;
  const ticks = [];
  for (let d = 0; d < 360; d += 5) {
    ticks.push(<Tick key={d} deg={d} inner={d % 30 === 0 ? 76 : d % 10 === 0 ? 82 : 87} outer={94} className={d % 10 === 0 ? "ck-tick-major" : "ck-tick"} />);
  }
  const labels = { 0: "N", 30: "3", 60: "6", 90: "E", 120: "12", 150: "15", 180: "S", 210: "21", 240: "24", 270: "W", 300: "30", 330: "33" };
  return (
    <Gauge
      title="Track"
      subtitle="Degrees true · ground track, not heading"
      readout={track == null ? "" : `${String(Math.round(track) % 360).padStart(3, "0")}° ${compass(track)}`}
      missing={track == null}
    >
      <g className="ck-needle-g ck-card" style={{ transform: `rotate(${card}deg)` }}>
        {ticks}
        {Object.keys(labels).map((d) => (
          <g key={d} transform={`rotate(${d})`}>
            <text y={-58} textAnchor="middle" className={`ck-num ${["0", "90", "180", "270"].includes(d) ? "ck-cardinal" : ""}`}>{labels[d]}</text>
          </g>
        ))}
      </g>
      <path d="M0 -96 L7 -84 L-7 -84 Z" className="ck-lubber" />
      <path d="M0 -34 L5 -10 L34 2 L34 8 L5 2 L3 22 L12 30 L12 34 L0 30 L-12 34 L-12 30 L-3 22 L-5 2 L-34 8 L-34 2 L-5 -10 Z" className="ck-plane" />
      <OffFlag show={track == null} />
    </Gauge>
  );
}

function VerticalSpeed({ rate }) {
  const max = 6000;
  const clamped = rate == null ? 0 : Math.max(-max, Math.min(max, rate));
  const deg = -90 + (clamped / max) * 170;
  const ticks = [];
  for (let v = -max; v <= max; v += 500) {
    ticks.push(<Tick key={v} deg={-90 + (v / max) * 170} inner={v % 1000 === 0 ? 78 : 86} outer={94} className={v % 1000 === 0 ? "ck-tick-major" : "ck-tick"} />);
  }
  const labels = [];
  for (let v = -max; v <= max; v += 1000) {
    if (v === -max || v === max) continue;
    labels.push(<DialLabel key={v} deg={-90 + (v / max) * 170} r={64}>{Math.abs(v / 1000)}</DialLabel>);
  }
  return (
    <Gauge
      title="Vertical speed"
      subtitle="Feet per minute · dial ×1000"
      readout={rate == null ? "" : `${rate > 0 ? "+" : ""}${(Math.round(rate / 10) * 10).toLocaleString("en-US")} fpm`}
      missing={rate == null}
    >
      {ticks}
      {labels}
      <text x={26} y={-20} className="ck-unit-sm">UP</text>
      <text x={26} y={30} className="ck-unit-sm">DN</text>
      <text x={-6} y={-30} textAnchor="middle" className="ck-unit">V/S</text>
      <Needle deg={deg} />
      <OffFlag show={rate == null} />
    </Gauge>
  );
}

export default function CockpitView({ plane, context, monitorArea, feedState, followTarget }) {
  const gs = num(plane && plane.groundSpeed);
  const alt = altitudeFt(plane);
  const track = num(plane && plane.track);
  const rate = num(plane && plane.verticalRate);
  const dist = distanceParts(plane, monitorArea);
  const squawk = plane && plane.squawk;
  const emergency = plane && (plane.emergency || ["7500", "7600", "7700"].includes(squawk));

  return (
    <section className="dm-stage dm-cockpit" aria-label="Cockpit instrument display">
      <header className="ck-glare">
        <div className="ck-ident">
          <strong>{plane ? flightId(plane) : "NO TARGET"}</strong>
          <span>{plane ? `${airlineName(plane) || "Operator not in feed"} · ${typeLabel(plane) || "Type not in feed"}${secondaryId(plane) ? ` · ${secondaryId(plane)}` : ""}` : "Waiting for aircraft"}</span>
        </div>
        <div className="ck-annunciators" aria-label="Annunciators">
          <span className={`ck-ann ${plane && plane.isOnGround ? "on-amber" : ""}`}>GND</span>
          <span className={`ck-ann ${phaseLabel(plane) === "CLIMBING" ? "on-green" : ""}`}>CLB</span>
          <span className={`ck-ann ${phaseLabel(plane) === "DESCENDING" ? "on-green" : ""}`}>DES</span>
          <span className={`ck-ann ${emergency ? "on-red" : ""}`}>EMER</span>
          <span className="ck-ann ck-sq">SQ {squawk || "----"}</span>
        </div>
        <FeedBadge feedState={feedState} />
      </header>

      {!plane ? (
        <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="ck-empty" />
      ) : (
        <div className="ck-panel">
          <SpeedGauge gs={gs} />
          <Altimeter alt={alt} ground={plane.altitude === "ground"} />
          <HeadingIndicator track={track} />
          <VerticalSpeed rate={rate} />
        </div>
      )}

      <footer className="ck-foot">
        <span>{plane ? (context.place ? `${plane.isOnGround ? "At" : "Over"} ${context.place}` : "Resolving place…") : ""}</span>
        <span>{dist.value != null ? `${dist.value} NM ${dist.ref}` : ""}</span>
        {plane && <PositionAge plane={plane} />}
        <DataCredit />
      </footer>
    </section>
  );
}
