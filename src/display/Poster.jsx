import React from "react";
import { DataCredit, FeedBadge, NoAircraft, PositionAge, airlineAccent, airlineName, AirlineLogo } from "./shared.jsx";
import { altParts, distanceParts, flightId, num, phaseLabel, show, speedParts, trackParts, typeLabel, upper } from "./format.js";

function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function PosterArt({ accent, tilt }) {
  const rays = [];
  for (let i = 0; i < 14; i += 1) {
    const a0 = (-180 + i * (180 / 14)) * (Math.PI / 180);
    const a1 = a0 + (90 / 14) * (Math.PI / 180);
    rays.push(
      <polygon
        key={i}
        points={`300,470 ${300 + Math.cos(a0) * 900},${470 + Math.sin(a0) * 900} ${300 + Math.cos(a1) * 900},${470 + Math.sin(a1) * 900}`}
      />
    );
  }
  return (
    <svg className="poster-art" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="600" height="800" fill="var(--p-sky)" />
      <g fill="var(--p-ray)">{rays}</g>
      <circle cx="300" cy="470" r="150" fill="var(--p-sun)" />
      <circle cx="300" cy="470" r="150" fill="none" stroke="var(--p-cream)" strokeWidth="6" strokeDasharray="2 18" />
      {/* clouds */}
      <g fill="var(--p-cream)">
        <path d="M40 250 h150 a22 22 0 0 0 -30 -30 a34 34 0 0 0 -62 -8 a24 24 0 0 0 -40 14 a22 22 0 0 0 -18 24z" />
        <path d="M400 180 h160 a20 20 0 0 0 -26 -28 a30 30 0 0 0 -56 -10 a22 22 0 0 0 -40 12 a20 20 0 0 0 -38 26z" />
      </g>
      {/* mountains */}
      <path d="M0 560 L110 430 L170 500 L260 390 L360 520 L430 450 L600 590 L600 800 L0 800Z" fill="var(--p-far)" />
      <path d="M200 420 L260 390 L285 422 L262 410 L238 430Z" fill="var(--p-cream)" />
      <path d="M0 620 L90 560 L190 640 L320 540 L470 650 L600 590 L600 800 L0 800Z" fill="var(--p-mid)" />
      <path d="M0 690 L600 660 L600 800 L0 800Z" fill="var(--p-near)" />
      <g stroke="var(--p-cream)" strokeWidth="5" strokeLinecap="round" opacity="0.7">
        <path d="M40 720 h120" />
        <path d="M220 740 h180" />
        <path d="M440 712 h110" />
        <path d="M110 765 h160" />
      </g>
      {/* aircraft — original side-view illustration */}
      <g transform={`translate(110 250) rotate(${tilt} 190 45) scale(1.28)`}>
        <path d="M38 40 L18 4 L44 4 L84 40 Z" fill={accent} />
        <path d="M30 46 L4 40 L8 36 L58 42 Z" fill="var(--p-ink)" opacity="0.85" />
        <path d="M24 50 C24 40 40 36 70 36 L250 36 C274 36 292 42 302 50 C292 57 274 62 250 62 L52 62 C34 62 24 58 24 50 Z" fill="var(--p-cream)" stroke="var(--p-ink)" strokeWidth="3" />
        <path d="M40 54 L270 54 C282 54 292 52 300 50 C292 56 276 60 252 60 L52 60 C44 60 40 58 40 54Z" fill={accent} />
        <g fill="var(--p-ink)">
          {Array.from({ length: 16 }).map((_, i) => (
            <rect key={i} x={86 + i * 11} y="42" width="5" height="6" rx="2" />
          ))}
          <path d="M276 41 L292 45 L286 48 L272 46Z" />
        </g>
        <path d="M128 56 L190 56 L120 92 L102 92 Z" fill="var(--p-ink)" />
        <rect x="132" y="66" width="40" height="13" rx="6" fill={accent} stroke="var(--p-ink)" strokeWidth="2.5" />
      </g>
    </svg>
  );
}

export default function PosterView({ plane, context, monitorArea, feedState, followTarget }) {
  const rawAccent = airlineAccent(plane);
  const accent = rawAccent && luminance(rawAccent) < 0.8 ? rawAccent : "#c8553d";
  const rate = num(plane && plane.verticalRate);
  const tilt = rate == null ? -4 : rate > 250 ? -11 : rate < -250 ? 5 : -2;
  const route = context.route;
  const fromName = route ? route.originName || route.origin : "";
  const toName = route ? route.destinationName || route.destination : "";
  const headline = plane
    ? fromName && toName
      ? `${fromName} to ${toName}`
      : context.place
        ? context.place.split(",")[0]
        : "Locating…"
    : "Clear skies";
  const kicker = plane
    ? fromName && toName
      ? context.routeConfidence
      : plane.isOnGround
        ? "Now at"
        : "Now flying over"
    : "No aircraft in range";
  const region = context.place && context.place.includes(",") ? context.place.split(",").slice(1).join(",").trim() : "";
  const distance = distanceParts(plane, monitorArea);
  const name = airlineName(plane);

  return (
    <section className="dm-stage dm-poster" style={{ "--p-accent": accent }} aria-label="Aviation poster display">
      <div className="poster-sheet">
        <div className="poster-frame">
          <PosterArt accent={accent} tilt={tilt} />
          <div className="poster-type">
            <div className="poster-top">
              <span className="poster-brand">Flight Op · Skyward Travel Series</span>
              <FeedBadge feedState={feedState} className="poster-feed" />
            </div>
            {!plane ? (
              <NoAircraft feedState={feedState} followTarget={followTarget} monitorArea={monitorArea} className="poster-empty" />
            ) : (
              <>
                <div className="poster-title">
                  <span className="poster-kicker">{kicker}</span>
                  <h2>{headline}</h2>
                  {region && !(fromName && toName) && <span className="poster-region">{region}</span>}
                  {!(fromName && toName) && <span className="poster-note">Route not in live feed — shown: actual position</span>}
                </div>
                <div className="poster-band">
                  <div className="poster-airline">
                    <AirlineLogo plane={plane} className="poster-logo" fallback="none" />
                    <div>
                      <strong>{name || "Operator not in feed"}</strong>
                      <span>
                        {flightId(plane)} · {typeLabel(plane) || "Type not in feed"}
                      </span>
                    </div>
                  </div>
                  <dl className="poster-stats">
                    <div><dt>Altitude</dt><dd>{show(altParts(plane), "N/A")}<small>{altParts(plane).value == null ? "" : " ft"}</small></dd></div>
                    <div><dt>Ground speed</dt><dd>{show(speedParts(plane), "N/A")}<small>{speedParts(plane).value == null ? "" : " kt"}</small></dd></div>
                    <div><dt>Track</dt><dd>{show(trackParts(plane), "N/A")}<small>{trackParts(plane).unit}</small></dd></div>
                    <div><dt>Distance</dt><dd>{show(distance, "N/A")}<small>{distance.value == null ? "" : ` NM ${distance.ref}`}</small></dd></div>
                  </dl>
                  <div className="poster-foot">
                    <span>{upper(phaseLabel(plane))}</span>
                    <PositionAge plane={plane} />
                    <DataCredit />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
