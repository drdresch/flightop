import React from "react";
import { useAircraftContext } from "./hooks.js";
import { useFeedState } from "./shared.jsx";
import SplitFlapView from "./SplitFlap.jsx";
import LedMatrixView from "./LedMatrix.jsx";
import PosterView from "./Poster.jsx";
import RadarScopeView from "./RadarScope.jsx";
import FlightBoardView from "./FlightBoard.jsx";
import CockpitView from "./Cockpit.jsx";
import BlueprintView from "./Blueprint.jsx";
import RouteMapView from "./RouteMap.jsx";

const VIEWS = {
  splitflap: SplitFlapView,
  led: LedMatrixView,
  poster: PosterView,
  radar: RadarScopeView,
  board: FlightBoardView,
  cockpit: CockpitView,
  blueprint: BlueprintView,
  map: RouteMapView,
};

/**
 * Renders one of the alternate display styles. Every style receives the SAME
 * live aircraft list and the SAME selected aircraft as the Classic display.
 */
export default function DisplayStage({ mode, plane, aircraft, boardAircraft, monitorArea, feed, followTarget, reducedMotion, onSelectPlane, scanLabel, routeFits }) {
  const feedState = useFeedState(feed);
  const context = useAircraftContext(plane, routeFits);
  const View = VIEWS[mode] || SplitFlapView;
  return (
    <div className={`dm-root dm-mode-${mode} ${reducedMotion ? "dm-reduced" : ""} dm-feed-state-${feedState.state}`}>
      <View
        plane={plane}
        aircraft={mode === "board" ? boardAircraft : aircraft}
        context={context}
        monitorArea={monitorArea}
        feedState={feedState}
        followTarget={followTarget}
        reducedMotion={reducedMotion}
        onSelectPlane={onSelectPlane}
        scanLabel={scanLabel}
      />
      {(feedState.state === "stale" || ((feedState.state === "offline" || feedState.state === "error") && plane)) && (
        <div className="dm-stale-veil" role="alert">
          <strong>{feedState.label}</strong>
          <span>{feedState.detail}</span>
        </div>
      )}
    </div>
  );
}
