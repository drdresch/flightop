import { useEffect, useRef, useState } from "react";
import { getRouteForAircraft } from "../lib/routeResolver.js";

/**
 * Resolves the human place name (via the existing /api/location edge function)
 * and any route (source-provided fields first, then the existing /api/route
 * edge function) for the selected aircraft. Mirrors the Classic display logic so
 * every mode shows exactly the same facts.
 */
export function useAircraftContext(plane, routeFits) {
  const [place, setPlace] = useState("");
  const [resolvedRoute, setResolvedRoute] = useState(null);
  const sourceRoute = plane ? getRouteForAircraft(plane) : null;
  const hasSourceRoute = Boolean(
    sourceRoute && (sourceRoute.origin || sourceRoute.destination || sourceRoute.originName || sourceRoute.destinationName)
  );
  const route = hasSourceRoute ? sourceRoute : resolvedRoute;
  const hasRoute = Boolean(route && (route.origin || route.destination || route.originName || route.destinationName));

  const lat = plane ? plane.lat : null;
  const lon = plane ? plane.lon : null;
  const altitude = plane ? plane.altitude : null;
  const id = plane ? plane.id : null;

  useEffect(() => {
    if (!plane || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      setPlace("");
      return undefined;
    }
    let cancelled = false;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      altitude: String(altitude === "ground" ? 0 : altitude || ""),
    });
    setPlace("");
    fetch(`/api/location?${params}`, controller ? { signal: controller.signal } : undefined)
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled && data && data.ok && data.label) setPlace(data.label);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (controller) controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lat, lon, altitude]);

  const callsign = plane && plane.callsign ? plane.callsign.trim().toUpperCase() : "";
  useEffect(() => {
    setResolvedRoute(null);
    if (!plane || hasSourceRoute || !/^[A-Z]{3}\d/.test(callsign)) return undefined;
    let cancelled = false;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const params = new URLSearchParams({
      callsign,
      hex: plane.hex || "",
      registration: plane.registration || "",
      lat: String(plane.lat),
      lon: String(plane.lon),
      track: String(plane.track == null ? "" : plane.track),
      altitude: String(plane.altitude === "ground" ? 0 : plane.altitude == null ? "" : plane.altitude),
      speed: String(plane.groundSpeed == null ? "" : plane.groundSpeed),
      observedAt: String(Date.now()),
    });
    fetch(`/api/route?${params}`, controller ? { signal: controller.signal } : undefined)
      .then((response) => response.json())
      .then((data) => {
        if (cancelled || !data || !data.ok || !data.found || !data.route) return;
        if (routeFits && !routeFits(data.route, plane)) return;
        setResolvedRoute(data.route);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (controller) controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, callsign, hasSourceRoute]);

  return {
    place,
    route: hasRoute ? route : null,
    routeIsConfirmed: hasSourceRoute,
    routeConfidence: hasRoute ? (hasSourceRoute ? "Source-provided route" : route.routeConfidence || "Likely route") : "",
  };
}

/** Re-renders every `ms` so "x seconds ago" / stale labels stay honest. */
export function useNow(ms = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

export function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function usePrefersReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let mql;
    try {
      mql = window.matchMedia(query);
    } catch {
      return undefined;
    }
    const update = () => setReduced(mql.matches);
    if (mql.addEventListener) mql.addEventListener("change", update);
    else if (mql.addListener) mql.addListener(update);
    return () => {
      if (mql.removeEventListener) mql.removeEventListener("change", update);
      else if (mql.removeListener) mql.removeListener(update);
    };
  }, []);
  return reduced;
}

/** Element size with a window-resize fallback for browsers without ResizeObserver. */
export function useElementSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      setSize((prev) =>
        Math.round(prev.width) === Math.round(rect.width) && Math.round(prev.height) === Math.round(rect.height)
          ? prev
          : { width: rect.width, height: rect.height }
      );
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, []);
  return [ref, size];
}

/**
 * Screen Wake Lock while `active`. Gracefully reports "unsupported" (e.g. older
 * Safari) or "denied" instead of throwing. Re-acquires after the tab returns.
 */
export function useWakeLock(active) {
  const [state, setState] = useState("off");
  useEffect(() => {
    if (!active) {
      setState("off");
      return undefined;
    }
    if (typeof navigator === "undefined" || !navigator.wakeLock || !navigator.wakeLock.request) {
      setState("unsupported");
      return undefined;
    }
    let sentinel = null;
    let cancelled = false;
    const request = () => {
      navigator.wakeLock
        .request("screen")
        .then((lock) => {
          if (cancelled) {
            lock.release().catch(() => {});
            return;
          }
          sentinel = lock;
          setState("on");
          lock.addEventListener("release", () => {
            if (!cancelled) setState("released");
          });
        })
        .catch(() => {
          if (!cancelled) setState("denied");
        });
    };
    request();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) request();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinel && !sentinel.released) sentinel.release().catch(() => {});
    };
  }, [active]);
  return state;
}

export function fullscreenSupported() {
  if (typeof document === "undefined") return false;
  const el = document.documentElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

export function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

export function requestFullscreen() {
  const el = document.documentElement;
  try {
    const result = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null;
    if (result && result.catch) result.catch(() => {});
  } catch {
    // Fullscreen can be refused (iPhone Safari, iframes). Presentation mode still fills the window.
  }
}

export function exitFullscreen() {
  try {
    if (!isFullscreen()) return;
    const result = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen ? document.webkitExitFullscreen() : null;
    if (result && result.catch) result.catch(() => {});
  } catch {
    // ignore
  }
}

/** Calls back with `true` after `ms` with no pointer/touch/key activity. */
export function useIdle(enabled, ms = 3500) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setIdle(false);
      return undefined;
    }
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), ms);
    };
    wake();
    const events = ["pointermove", "pointerdown", "touchstart", "keydown", "mousemove"];
    events.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
    };
  }, [enabled, ms]);
  return idle;
}
