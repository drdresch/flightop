import React, { useEffect, useRef, useState } from "react";
import { getAircraftIconLabel, getAircraftIconPath } from "../lib/aircraftIcons.js";
import { AirlineLogo, DataCredit, FeedBadge, NoAircraft, PositionAge, airlineName } from "./shared.jsx";
import { altParts, distanceParts, flightId, phaseLabel, secondaryId, speedParts, typeLabel, upper } from "./format.js";

const FLAP_CHARS = /[A-Z0-9 \-./]/;

function sanitize(text, length) {
  const chars = upper(text)
    .split("")
    .map((ch) => (FLAP_CHARS.test(ch) ? ch : " "));
  const trimmed = chars.slice(0, length);
  while (trimmed.length < length) trimmed.push(" ");
  return trimmed;
}

/** One mechanical tile. Animates only when its character actually changes. */
function FlapChar({ ch, index, animate }) {
  const [current, setCurrent] = useState(ch);
  const [previous, setPrevious] = useState(ch);
  const [flipping, setFlipping] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return undefined;
    }
    if (ch === current) return undefined;
    if (!animate) {
      setCurrent(ch);
      setPrevious(ch);
      return undefined;
    }
    setPrevious(current);
    setCurrent(ch);
    setFlipping(true);
    const timer = window.setTimeout(() => setFlipping(false), 520 + index * 45);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ch, animate]);

  const shownTop = current;
  const shownBottom = flipping ? previous : current;
  return (
    <span className={`flap ${flipping ? "is-flipping" : ""}`} style={{ animationDelay: `${index * 45}ms` }} aria-hidden="true">
      <span className="flap-half flap-top"><span>{shownTop}</span></span>
      <span className="flap-half flap-bottom"><span>{shownBottom}</span></span>
      {flipping && (
        <>
          <span className="flap-half flap-top flap-fold" style={{ animationDelay: `${index * 45}ms` }}><span>{previous}</span></span>
          <span className="flap-half flap-bottom flap-unfold" style={{ animationDelay: `${index * 45 + 230}ms` }}><span>{current}</span></span>
        </>
      )}
    </span>
  );
}

export function FlapRow({ text, length, animate, className = "", label }) {
  const chars = sanitize(text, length);
  return (
    <span className={`flap-row ${className}`} role="text" aria-label={label || String(text || "").trim() || "blank"}>
      {chars.map((ch, index) => (
        <FlapChar key={index} ch={ch} index={index} animate={animate} />
      ))}
    </span>
  );
}

function FlapStat({ label, parts, length, animate, note }) {
  const value = parts.value == null ? "" : String(parts.value).replace(/,/g, "");
  return (
    <div className="sf-stat">
      <span className="sf-label">{label}</span>
      <div className="sf-stat-value">
        <FlapRow text={value || "-".repeat(Math.min(3, length))} length={length} animate={animate} label={`${label} ${value || "not in feed"} ${parts.unit || ""}`} />
        <span className="sf-unit">{parts.value == null ? "N/A" : parts.unit}</span>
      </div>
      {note && <small>{note}</small>}
    </div>
  );
}

export default function SplitFlapView({ plane, context, monitorArea, feedState, followTarget, reducedMotion }) {
  const animate = !reducedMotion;
  const route = context.route;
  const from = route ? route.origin || "" : "";
  const to = route ? route.destination || "" : "";
  const hasCodes = Boolean(from && to);
  const name = airlineName(plane);
  const distance = distanceParts(plane, monitorArea);

  return (
    <section className="dm-stage dm-splitflap" aria-label="Split-flap display">
      <header className="sf-head">
        <span className="sf-brand">FLIGHT OP <em>/ Departures-style flap board</em></span>
        <FeedBadge feedState={feedState} />
      </header>

      {!plane ? (
        <div className="sf-body">
          <FlapRow text="NO TRAFFIC" length={10} animate={animate} className="sf-hero" />
          <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="sf-empty" />
        </div>
      ) : (
        <div className="sf-body">
          {hasCodes ? (
            <div className="sf-route">
              <div className="sf-airport">
                <span className="sf-label">From</span>
                <FlapRow text={from} length={4} animate={animate} className="sf-hero" />
                <span className="sf-city">{route.originName || route.originLabel || "City not in feed"}</span>
              </div>
              <svg className="sf-route-plane" viewBox="0 0 64 32" aria-hidden="true">
                <path d="M2 17h22l10-13h5l-5 13h14l5-6h4l-3 8 3 8h-4l-5-6H34l5 13h-5L24 21H2z" fill="currentColor" />
              </svg>
              <div className="sf-airport">
                <span className="sf-label">To</span>
                <FlapRow text={to} length={4} animate={animate} className="sf-hero" />
                <span className="sf-city">{route.destinationName || route.destinationLabel || "City not in feed"}</span>
              </div>
            </div>
          ) : (
            <div className="sf-route sf-route-none">
              <div className="sf-airport">
                <span className="sf-label">Flight</span>
                <FlapRow text={flightId(plane)} length={8} animate={animate} className="sf-hero" />
                <span className="sf-city">
                  Origin and destination are not in the live ADS-B feed
                </span>
              </div>
            </div>
          )}

          <div className="sf-ident">
            <AirlineLogo plane={plane} className="sf-logo" />
            <div className="sf-ident-text">
              <span className="sf-label">{name ? "Operator" : "Operator not in feed"}</span>
              <FlapRow text={name || "UNKNOWN"} length={Math.max(10, Math.min(22, (name || "UNKNOWN").length))} animate={animate} className="sf-mid" />
            </div>
            {hasCodes && (
              <div className="sf-ident-text">
                <span className="sf-label">Flight</span>
                <FlapRow text={flightId(plane)} length={8} animate={animate} className="sf-mid" />
              </div>
            )}
            <div className="sf-type">
              <img src={getAircraftIconPath(plane)} alt="" title={getAircraftIconLabel(plane)} />
              <span>{typeLabel(plane) || "Aircraft type not in feed"}</span>
              {secondaryId(plane) && <small>{secondaryId(plane)}</small>}
            </div>
          </div>

          <div className="sf-stats">
            <FlapStat label="Altitude" parts={altParts(plane)} length={6} animate={animate} note={phaseLabel(plane)} />
            <FlapStat label="Ground speed" parts={speedParts(plane)} length={3} animate={animate} />
            <FlapStat label="Distance" parts={distance} length={4} animate={animate} note={distance.ref || (monitorArea.source === "follow" ? "Follow mode" : "")} />
          </div>

          <footer className="sf-foot">
            <span>{context.place ? `${plane.isOnGround ? "At" : "Over"} ${context.place}` : "Resolving place name…"}</span>
            <PositionAge plane={plane} />
            <DataCredit />
          </footer>
        </div>
      )}
    </section>
  );
}
