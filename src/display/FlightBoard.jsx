import React, { useEffect, useState } from "react";
import { getAircraftIconPath } from "../lib/aircraftIcons.js";
import { AirlineLogo, DataCredit, FeedBadge, NoAircraft, airlineName } from "./shared.jsx";
import { useElementSize } from "./hooks.js";
import { altParts, compass, distanceParts, flightId, phaseLabel, show, speedParts } from "./format.js";
import { getRouteForAircraft } from "../lib/routeResolver.js";

const PAGE_MS = 12_000;

export default function FlightBoardView({ aircraft, plane, monitorArea, feedState, followTarget, onSelectPlane, scanLabel }) {
  const [bodyRef, size] = useElementSize();
  const rowHeight = Math.max(38, Math.min(84, size.height / 9 || 56));
  const perPage = Math.max(3, Math.floor((size.height || 500) / rowHeight));
  const pages = Math.max(1, Math.ceil(aircraft.length / perPage));
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (page >= pages) setPage(0);
  }, [page, pages]);

  useEffect(() => {
    if (pages <= 1) return undefined;
    const timer = window.setInterval(() => setPage((p) => (p + 1) % pages), PAGE_MS);
    return () => window.clearInterval(timer);
  }, [pages]);

  const rows = aircraft.slice(page * perPage, page * perPage + perPage);
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="dm-stage dm-board" aria-label="Overhead flight board" style={{ "--row-h": `${rowHeight}px` }}>
      <header className="fb-head">
        <div className="fb-title">
          <span className="fb-glyph" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M2 14h7l5-9h2.5l-2.5 9h5l2-3h2l-1.2 4 1.2 4h-2l-2-3h-5l2.5 9H14l-5-9H2z" fill="currentColor" /></svg>
          </span>
          <div>
            <strong>Overhead now</strong>
            <span>{monitorArea.label} · {scanLabel}</span>
          </div>
        </div>
        <div className="fb-clock">
          <strong>{time}</strong>
          <FeedBadge feedState={feedState} />
        </div>
      </header>

      <div className="fb-table" role="table" aria-label="Aircraft in watch area">
        <div className="fb-row fb-colhead" role="row">
          <span role="columnheader" className="c-flight">Flight</span>
          <span role="columnheader" className="c-type">Aircraft</span>
          <span role="columnheader" className="c-route">From / To</span>
          <span role="columnheader" className="c-alt">Altitude</span>
          <span role="columnheader" className="c-spd">Speed</span>
          <span role="columnheader" className="c-dist">Distance</span>
          <span role="columnheader" className="c-status">Status</span>
        </div>
        <div className="fb-body" ref={bodyRef} role="rowgroup">
          {!aircraft.length && <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="fb-empty" />}
          {rows.map((p) => {
            const route = getRouteForAircraft(p);
            const from = route.origin || route.originName;
            const to = route.destination || route.destinationName;
            const dist = distanceParts(p, monitorArea);
            const selected = plane && plane.id === p.id;
            const status = phaseLabel(p);
            return (
              <div
                key={p.id}
                className={`fb-row ${selected ? "is-selected" : ""}`}
                role="row"
                tabIndex={0}
                aria-selected={selected ? "true" : "false"}
                onClick={() => onSelectPlane(p)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectPlane(p);
                  }
                }}
              >
                <span role="cell" className="c-flight">
                  <AirlineLogo plane={p} className="fb-logo" />
                  <span>
                    <b>{flightId(p)}</b>
                    <small>{airlineName(p) || p.registration || "Operator n/a"}</small>
                  </span>
                </span>
                <span role="cell" className="c-type">
                  <img src={getAircraftIconPath(p)} alt="" aria-hidden="true" />
                  <span>{p.typeCode || "—"}<small>{p.description || "Type not in feed"}</small></span>
                </span>
                <span role="cell" className="c-route">
                  {from && to ? `${from} → ${to}` : <span className="fb-na">Route n/a</span>}
                </span>
                <span role="cell" className="c-alt">{show(altParts(p))}{altParts(p).value && altParts(p).value !== "GND" ? <small> ft</small> : null}</span>
                <span role="cell" className="c-spd">{show(speedParts(p))}{speedParts(p).value ? <small> kt</small> : null}</span>
                <span role="cell" className="c-dist">
                  {dist.value == null ? "—" : dist.value}
                  {dist.value != null && <small> NM {compass(p.bearingFromCenter)}</small>}
                </span>
                <span role="cell" className={`c-status st-${status.toLowerCase().replace(/\s+/g, "-") || "unknown"}`}>{status || "—"}</span>
              </div>
            );
          })}
        </div>
      </div>

      <footer className="fb-foot">
        <span>{aircraft.length} aircraft{pages > 1 ? ` · page ${page + 1} of ${pages}` : ""}</span>
        <span>Routes appear only when the feed provides them · Status from live vertical rate</span>
        <DataCredit />
      </footer>
    </section>
  );
}
