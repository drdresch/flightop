import React from "react";
import { AirlineLogo, DataCredit, FeedBadge, NoAircraft, PositionAge, airlineName } from "./shared.jsx";
import { altParts, distanceParts, flightId, phaseLabel, rateParts, secondaryId, speedParts, trackParts, typeLabel, upper } from "./format.js";

function Dots({ children, className = "", tone = "white", as: Tag = "span", label }) {
  return (
    <Tag className={`led-glow led-${tone} ${className}`} aria-label={label}>
      <span className="led-dots">{children}</span>
    </Tag>
  );
}

function LedStat({ label, parts, extra }) {
  return (
    <div className="led-stat">
      <Dots tone="amber" className="led-stat-label">{label}</Dots>
      <Dots tone={parts.value == null ? "dim" : "white"} className="led-stat-value">
        {parts.value == null ? "N/A" : `${parts.value}`}
        <small>{parts.value == null ? "" : parts.unit}</small>
      </Dots>
      {extra && <Dots tone="dim" className="led-stat-extra">{extra}</Dots>}
    </div>
  );
}

export default function LedMatrixView({ plane, context, monitorArea, feedState, followTarget, reducedMotion }) {
  const route = context.route;
  const from = route ? route.origin || route.originName : "";
  const to = route ? route.destination || route.destinationName : "";
  const placeParts = context.place ? context.place.split(",") : [];
  const placeLine = placeParts.length ? `${plane && plane.isOnGround ? "AT" : "OVER"} ${upper(placeParts[0].trim())}` : "LOCATING…";
  const placeRegion = placeParts.length > 1 ? upper(placeParts.slice(1).join(",").trim()) : "";
  const distance = distanceParts(plane, monitorArea);
  const longPlace = placeLine.length > 22;

  return (
    <section className={`dm-stage dm-led ${reducedMotion ? "" : "led-animate"}`} aria-label="LED matrix display">
      <div className="led-panel">
        <header className="led-head">
          <Dots tone="amber" className="led-brand">FLIGHT OP</Dots>
          <FeedBadge feedState={feedState} className="led-feed" />
        </header>

        {!plane ? (
          <div className="led-body led-body-empty">
            <Dots tone="amber" className="led-hero">NO TRAFFIC</Dots>
            <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="led-empty" />
          </div>
        ) : (
          <div className="led-body">
            <div className="led-ident">
              <AirlineLogo plane={plane} className="led-logo" />
              <div>
                <Dots tone="white" className="led-flight">{flightId(plane)}</Dots>
                <Dots tone="dim" className="led-sub">
                  {upper(airlineName(plane) || "OPERATOR N/A")}
                  {secondaryId(plane) ? ` · ${secondaryId(plane)}` : ""}
                </Dots>
              </div>
            </div>

            <div className="led-route">
              {from && to ? (
                <Dots tone="white" className="led-hero" label={`Route ${from} to ${to}`}>
                  {upper(from)}
                  <span className="led-arrow" aria-hidden="true">›</span>
                  {upper(to)}
                </Dots>
              ) : (
                <div className={`led-marquee ${longPlace && !reducedMotion ? "is-scrolling" : ""}`}>
                  <Dots tone="white" className="led-hero led-place">{placeLine}</Dots>
                </div>
              )}
              <Dots tone="amber" className="led-route-note">
                {from && to ? upper(context.routeConfidence) : `${placeRegion ? `${placeRegion} · ` : ""}ROUTE NOT IN LIVE FEED · ACTUAL POSITION`}
              </Dots>
            </div>

            <div className="led-type">
              <Dots tone="dim">{upper(typeLabel(plane) || "TYPE N/A")}</Dots>
              <Dots tone="amber">{phaseLabel(plane) || " "}</Dots>
            </div>

            <div className="led-stats">
              <LedStat label="ALT" parts={altParts(plane)} />
              <LedStat label="GS" parts={speedParts(plane)} />
              <LedStat label="TRK" parts={trackParts(plane)} />
              <LedStat label="V/S" parts={rateParts(plane)} />
              <LedStat label="DIST" parts={distance} extra={upper(distance.ref)} />
            </div>

            <footer className="led-foot">
              <PositionAge plane={plane} />
              <DataCredit />
            </footer>
          </div>
        )}
      </div>
    </section>
  );
}
