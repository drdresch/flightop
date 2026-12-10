import React, { useEffect, useState } from "react";
import { getAirlineIdentity } from "../lib/airlines.js";
import { useNow, useOnline } from "./hooks.js";
import { positionAgeSeconds } from "./format.js";

export const STALE_AFTER_MS = 45_000; // three missed 15 s polls

export const DISPLAY_MODES = [
  { id: "classic", label: "Classic", hint: "The original Flight Op wall display" },
  { id: "splitflap", label: "Split-Flap", hint: "Mechanical flip tiles on off-white" },
  { id: "led", label: "LED Matrix", hint: "Dot-matrix sign, white and amber" },
  { id: "poster", label: "Travel Poster", hint: "Mid-century airline poster" },
  { id: "radar", label: "Radar Scope", hint: "True relative positions and tracks" },
  { id: "board", label: "Flight Board", hint: "Overhead airport-style table" },
  { id: "cockpit", label: "Cockpit", hint: "Instrument gauges" },
  { id: "blueprint", label: "Blueprint", hint: "Technical drawing on navy grid" },
  { id: "map", label: "Live Map", hint: "Actual position on the map" },
];

export function modeLabel(id) {
  const mode = DISPLAY_MODES.find((m) => m.id === id);
  return mode ? mode.label : "Classic";
}

/** Live / stale / offline status derived from real fetch timestamps. */
export function useFeedState(feed) {
  const now = useNow(5000);
  const online = useOnline();
  const last = feed && feed.lastSuccessAt ? new Date(feed.lastSuccessAt).getTime() : 0;
  const ageMs = last ? Math.max(0, now - last) : null;
  let state = "live";
  if (!last && !(feed && feed.error)) state = "loading";
  else if (!online) state = "offline";
  else if (!last) state = "error";
  else if (ageMs > STALE_AFTER_MS) state = "stale";
  else if (feed && feed.error) state = "retrying";
  const labels = {
    loading: "CONNECTING",
    live: "LIVE",
    retrying: "RETRYING",
    error: "FEED ERROR",
    stale: "STALE",
    offline: "OFFLINE",
  };
  const time = last ? new Date(last).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
  let detail = "";
  if (state === "loading") detail = "Waiting for first ADS-B update";
  else if (state === "live") detail = `Updated ${time}`;
  else if (state === "retrying") detail = `Last good update ${time} · feed error, retrying`;
  else if (state === "error") detail = "ADS-B service returned no data · retrying every 15 s";
  else if (state === "stale") detail = `Data from ${time} · ${Math.round(ageMs / 1000)}s old`;
  else if (state === "offline") detail = last ? `No connection · showing data from ${time}` : "No connection to the ADS-B feed";
  if (feed && feed.autoRefresh === false && state === "live") detail += " · auto refresh off";
  return { state, label: labels[state], detail, online, ageMs };
}

export function FeedBadge({ feedState, className = "" }) {
  return (
    <span className={`dm-feed dm-feed-${feedState.state} ${className}`} role="status" aria-live="polite">
      <i aria-hidden="true" />
      <b>{feedState.label}</b>
      <span>{feedState.detail}</span>
    </span>
  );
}

export function PositionAge({ plane }) {
  const age = positionAgeSeconds(plane);
  if (age == null) return <span className="dm-age">Position age unknown</span>;
  const stale = age > 60;
  return (
    <span className={`dm-age ${stale ? "dm-age-stale" : ""}`}>
      {stale ? "Last position " : "Position "}
      {age < 1 ? "just now" : `${Math.round(age)}s old`}
    </span>
  );
}

/** Airline logo from the existing licensed set, or a neutral Flight Op mark. */
export function AirlineLogo({ plane, className = "", fallback = "mark" }) {
  const identity = getAirlineIdentity(plane || {});
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [identity.logoPath]);
  if (identity.logoPath && !failed) {
    return (
      <span className={`dm-logo ${className}`}>
        <img src={identity.logoPath} alt={`${identity.displayName} logo`} onError={() => setFailed(true)} />
      </span>
    );
  }
  if (fallback === "none") return null;
  return (
    <span className={`dm-logo dm-logo-fallback ${className}`} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        <path d="M4 22 L36 14 L36 18 L20 23 L26 34 L22 35 L14 25 L4 27 Z" fill="currentColor" />
      </svg>
    </span>
  );
}

export function airlineName(plane) {
  if (!plane) return "";
  const identity = getAirlineIdentity(plane);
  return identity.type === "unknown" ? plane.operator || "" : identity.displayName;
}

export function airlineAccent(plane) {
  if (!plane) return null;
  return getAirlineIdentity(plane).accentColor || null;
}

/** Empty / waiting state, styled per mode via className. */
export function NoAircraft({ feedState, followTarget, monitorArea, className = "" }) {
  let title = "NO AIRCRAFT IN RANGE";
  let body = `Watching ${monitorArea ? monitorArea.label : "the area"}. The display updates when the next aircraft appears.`;
  if (feedState.state === "loading") {
    title = "CONNECTING";
    body = "Waiting for the first live ADS-B update.";
  } else if (feedState.state === "offline") {
    title = "OFFLINE";
    body = "This device has no connection. Nothing is shown rather than guessing.";
  } else if (feedState.state === "error") {
    title = "FEED UNAVAILABLE";
    body = "The live ADS-B service did not return data. Retrying automatically; nothing is shown rather than guessing.";
  } else if (followTarget) {
    title = `WAITING FOR ${String(followTarget.label || "").toUpperCase()}`;
    body = "The followed aircraft is not in the latest update.";
  }
  return (
    <div className={`dm-empty ${className}`} role="status">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}

export function DataCredit({ className = "" }) {
  return <span className={`dm-credit ${className}`}>Live ADS-B: adsb.fi open data</span>;
}

/** Text placeholder used everywhere a value is missing from the feed. */
export function Missing({ children = "Not in feed" }) {
  return <span className="dm-missing">{children}</span>;
}
