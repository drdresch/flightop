import React, { useEffect, useRef } from "react";
import { DISPLAY_MODES } from "./shared.jsx";

function Thumb({ id }) {
  // Tiny original previews so each option is recognisable at a glance.
  switch (id) {
    case "classic":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#0c0e10" /><rect x="5" y="8" width="12" height="12" fill="#f2ead8" /><rect x="22" y="9" width="18" height="4" fill="#f2ead8" /><rect x="22" y="16" width="12" height="3" fill="#f0ad3d" /><rect x="44" y="8" width="11" height="20" fill="#1d2023" /></svg>
      );
    case "splitflap":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#ebe4d3" />{[0, 1, 2].map((i) => <rect key={i} x={5 + i * 9} y="8" width="8" height="12" fill="#151515" />)}{[0, 1, 2].map((i) => <rect key={`b${i}`} x={33 + i * 9} y="8" width="8" height="12" fill="#151515" />)}<rect x="5" y="14" width="53" height="0.8" fill="#ebe4d3" /><rect x="5" y="25" width="30" height="3" fill="#151515" /></svg>
      );
    case "led":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#000" />{Array.from({ length: 12 }).map((_, i) => <circle key={i} cx={6 + i * 4.3} cy="13" r="1.3" fill={i % 3 ? "#fff" : "#ffb000"} />)}{Array.from({ length: 8 }).map((_, i) => <circle key={`l${i}`} cx={6 + i * 4.3} cy="25" r="1.1" fill="#ffb000" />)}</svg>
      );
    case "poster":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#e9dcc0" /><circle cx="30" cy="26" r="11" fill="#e2a63b" /><path d="M0 30 L15 20 L28 30 L44 18 L60 30 V36 H0Z" fill="#2f6f6a" /><path d="M14 14 L44 12 L46 14 L16 17Z" fill="#c8553d" /></svg>
      );
    case "radar":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#03110c" /><circle cx="30" cy="18" r="15" fill="none" stroke="#3fd28b" strokeWidth="0.8" /><circle cx="30" cy="18" r="8" fill="none" stroke="#3fd28b" strokeWidth="0.6" /><circle cx="38" cy="12" r="1.6" fill="#ffc94a" /><circle cx="24" cy="23" r="1.4" fill="#9ff5c8" /></svg>
      );
    case "board":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#101317" />{[0, 1, 2, 3].map((i) => <g key={i}><rect x="5" y={7 + i * 6.5} width="14" height="3" fill="#ffd23f" /><rect x="23" y={7 + i * 6.5} width="18" height="3" fill="#e9e6dc" /><rect x="45" y={7 + i * 6.5} width="10" height="3" fill="#ffd23f" /></g>)}</svg>
      );
    case "cockpit":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#17191b" />{[0, 1, 2].map((i) => <g key={i}><circle cx={12 + i * 18} cy="18" r="7.5" fill="#050505" stroke="#555" /><path d={`M${12 + i * 18} 18 L${15 + i * 18} 12`} stroke="#fff" strokeWidth="1.2" /></g>)}</svg>
      );
    case "blueprint":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#123766" /><path d="M30 5 L31.5 9 L31.5 15 L47 21 L47 23 L31.5 20 L31.5 28 L35 30 L35 31 L30 30 L25 31 L25 30 L28.5 28 L28.5 20 L13 23 L13 21 L28.5 15 L28.5 9Z" fill="none" stroke="#dbe9ff" strokeWidth="0.8" /></svg>
      );
    case "map":
      return (
        <svg viewBox="0 0 60 36"><rect width="60" height="36" fill="#d9dccf" /><path d="M0 22 C15 18 25 28 60 14" stroke="#9cb6c9" strokeWidth="5" fill="none" /><path d="M10 0 L22 36" stroke="#fff" strokeWidth="1.5" /><path d="M36 13 L39 20 L36 18 L33 20Z" fill="#c8553d" /></svg>
      );
    default:
      return null;
  }
}

export default function DisplayPicker({
  open,
  onClose,
  mode,
  onModeChange,
  cycleViews,
  onCycleViewsChange,
  cycleSeconds,
  onCycleSecondsChange,
  cycleFlights,
  onCycleFlightsChange,
  motion,
  onMotionChange,
  onStartKiosk,
  fullscreenAvailable,
  wakeLockState,
}) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const node = panelRef.current;
    const first = node && node.querySelector('[aria-checked="true"]');
    if (first) first.focus();
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    };
  }, [open]);

  if (!open) return null;

  function onRadioKey(event, index) {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = DISPLAY_MODES[(index + keys[event.key] + DISPLAY_MODES.length) % DISPLAY_MODES.length];
    onModeChange(next.id);
    const buttons = panelRef.current ? panelRef.current.querySelectorAll('[role="radio"]') : [];
    const target = buttons[(index + keys[event.key] + DISPLAY_MODES.length) % DISPLAY_MODES.length];
    if (target) target.focus();
  }

  const wakeText = {
    off: "Keeps the screen awake while in kiosk mode, where supported.",
    on: "Screen wake lock active.",
    unsupported: "This browser cannot keep the screen awake; set auto-lock to Never on the device.",
    denied: "Wake lock was refused by the browser; set auto-lock to Never on the device.",
    released: "Wake lock released by the system; it is requested again when the page is visible.",
  }[wakeLockState] || "";

  return (
    <div className="dp-scrim" onClick={onClose}>
      <div
        className="dp-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dp-title"
        ref={panelRef}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="dp-head">
          <h2 id="dp-title">Display style</h2>
          <button className="dp-close" onClick={onClose} aria-label="Close display settings">Close</button>
        </header>
        <div className="dp-grid" role="radiogroup" aria-label="Display style">
          {DISPLAY_MODES.map((m, index) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={mode === m.id ? "true" : "false"}
              tabIndex={mode === m.id ? 0 : -1}
              className={`dp-option ${mode === m.id ? "is-active" : ""}`}
              onClick={() => onModeChange(m.id)}
              onKeyDown={(event) => onRadioKey(event, index)}
            >
              <span className="dp-thumb" aria-hidden="true"><Thumb id={m.id} /></span>
              <strong>{m.label}</strong>
              <small>{m.hint}</small>
            </button>
          ))}
        </div>

        <div className="dp-settings">
          <fieldset>
            <legend>Auto-cycle</legend>
            <label className="dp-check">
              <input type="checkbox" checked={cycleViews} onChange={(event) => onCycleViewsChange(event.target.checked)} />
              <span>Cycle display styles <small>keeps the current flight</small></span>
            </label>
            <label className="dp-select">
              <span>Every</span>
              <select value={cycleSeconds} onChange={(event) => onCycleSecondsChange(Number(event.target.value))} disabled={!cycleViews}>
                {[30, 60, 120, 300].map((s) => (
                  <option key={s} value={s}>{s < 60 ? `${s} s` : `${s / 60} min`}</option>
                ))}
              </select>
            </label>
            <label className="dp-check">
              <input type="checkbox" checked={cycleFlights} onChange={(event) => onCycleFlightsChange(event.target.checked)} />
              <span>Cycle nearby flights <small>every 8 s, in scan order</small></span>
            </label>
          </fieldset>
          <fieldset>
            <legend>Motion</legend>
            {[
              ["system", "Follow device setting"],
              ["reduced", "Reduced motion"],
              ["full", "Full animation"],
            ].map(([value, label]) => (
              <label className="dp-check" key={value}>
                <input type="radio" name="dp-motion" value={value} checked={motion === value} onChange={() => onMotionChange(value)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Wall / kiosk</legend>
            <button className="dp-kiosk" onClick={onStartKiosk}>
              {fullscreenAvailable ? "Start full-screen kiosk" : "Start kiosk (fills window)"}
            </button>
            <p>
              {fullscreenAvailable ? "" : "This browser does not allow full screen for web pages; on iPhone/iPad use Share → Add to Home Screen. "}
              {wakeText} Exit with Esc or the small Exit button that appears when you tap or move the mouse.
            </p>
          </fieldset>
        </div>
        <p className="dp-keys">Keyboard: <kbd>[</kbd> / <kbd>]</kbd> previous / next style · <kbd>D</kbd> open this panel</p>
      </div>
    </div>
  );
}
