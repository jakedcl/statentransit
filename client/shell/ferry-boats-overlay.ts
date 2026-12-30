import maplibregl, { type Map as MlMap } from "maplibre-gl";
import { siferryTerminalByStopId } from "@config/multimodal-hubs";
import { ferryBoatsAt, type FerryBoat, type LonLat } from "../lib/ferry-boats";
import { formatNyTime } from "../lib/format";
import { fetchSiferrySailings, type SiferryDeparture } from "../lib/siferry";

/** Boats do about 6 m/s, so this is a pixel or two per step at street zoom. */
const STEP_MS = 500;
/** The schedule response covers over two hours; an hourly refresh always stays ahead of it. */
const REFRESH_MS = 60 * 60_000;
const RETRY_MS = 60_000;
/** Under every bus marker (see bus-marker-z-order.ts). */
const BOAT_Z_INDEX = "500000";

/** Double-ended hull from above, bow up. */
const BOAT_SVG = `<svg class="ferry-boat__hull" viewBox="0 0 18 38" aria-hidden="true" focusable="false"><rect class="ferry-boat__hit" x="-2" y="-7" width="36" height="52"/><path d="M9 1.5C13 5 16 9.5 16 14v10c0 4.5-3 9-7 12.5C5 33 2 28.5 2 24V14C2 9.5 5 5 9 1.5Z"/><rect class="ferry-boat__cabin" x="5.5" y="11" width="7" height="16" rx="2"/><path class="ferry-boat__bow" d="M9 4.5 11.6 8.5H6.4Z"/></svg>`;

function destination(boat: FerryBoat): string {
  return siferryTerminalByStopId(boat.departure.destinationStopId)?.shortName ?? "the other terminal";
}

function boatTimes(boat: FerryBoat): string {
  const leaves = formatNyTime(boat.departure.departureTime);
  const arrives = formatNyTime(boat.departure.arrivalTime);
  return boat.phase === "boarding"
    ? `Leaves ${leaves} · arrives about ${arrives}`
    : `Left ${leaves} · arrives about ${arrives}`;
}

function popupContent(boat: FerryBoat): HTMLElement {
  const el = document.createElement("div");
  el.className = "ferry-boat-popup";
  const title = document.createElement("strong");
  title.textContent = `Ferry to ${destination(boat)}`;
  const times = document.createElement("span");
  times.textContent = boatTimes(boat);
  const note = document.createElement("span");
  note.className = "ferry-boat-popup__note";
  note.textContent = "Estimated from the schedule, not GPS";
  el.append(title, times, note);
  return el;
}

type BoatMarker = {
  marker: maplibregl.Marker;
  boat: FerryBoat;
};

/** Moves schedule-estimated SI Ferry boats along `line`. Returns a cleanup function. */
export function attachFerryBoats(
  map: MlMap,
  host: HTMLElement,
  line: readonly LonLat[],
): () => void {
  const markers = new Map<string, BoatMarker>();
  let sailings: SiferryDeparture[] = [];
  let nextFetchAt = 0;
  let destroyed = false;
  let popup: { key: string; view: maplibregl.Popup } | null = null;

  const closePopup = () => {
    popup?.view.remove();
    popup = null;
  };

  const openPopup = (key: string) => {
    const boat = markers.get(key)?.boat;
    if (!boat) return;
    const wasOpen = popup?.key === key;
    closePopup();
    if (wasOpen) return;
    const view = new maplibregl.Popup({
      offset: 18,
      maxWidth: "300px",
      className: "ferry-boat-popup-shell",
    })
      .setLngLat([boat.lon, boat.lat])
      .setDOMContent(popupContent(boat))
      .addTo(map);
    popup = { key, view };
    view.on("close", () => {
      if (popup?.view === view) popup = null;
    });
  };

  const addMarker = (boat: FerryBoat): BoatMarker => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ferry-boat";
    el.innerHTML = BOAT_SVG;
    el.style.zIndex = BOAT_Z_INDEX;
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openPopup(boat.key);
    });
    const marker = new maplibregl.Marker({
      element: el,
      anchor: "center",
      rotationAlignment: "map",
      subpixelPositioning: true,
    })
      .setLngLat([boat.lon, boat.lat])
      .addTo(map);
    return { marker, boat };
  };

  const draw = (nowMs: number) => {
    const seen = new Set<string>();
    for (const boat of ferryBoatsAt(sailings, line, nowMs)) {
      seen.add(boat.key);
      let entry = markers.get(boat.key);
      const isNew = !entry;
      if (!entry) {
        entry = addMarker(boat);
        markers.set(boat.key, entry);
      }
      const phaseChanged = isNew || entry.boat.phase !== boat.phase;
      entry.boat = boat;
      entry.marker.setLngLat([boat.lon, boat.lat]).setRotation(boat.bearing);
      if (popup?.key === boat.key) popup.view.setLngLat([boat.lon, boat.lat]);
      if (phaseChanged) {
        const el = entry.marker.getElement();
        el.dataset.phase = boat.phase;
        el.setAttribute(
          "aria-label",
          `Ferry to ${destination(boat)}. ${boatTimes(boat)}. Estimated position.`,
        );
        if (popup?.key === boat.key) popup.view.setDOMContent(popupContent(boat));
      }
    }
    for (const [key, entry] of markers) {
      if (seen.has(key)) continue;
      if (popup?.key === key) closePopup();
      entry.marker.remove();
      markers.delete(key);
    }
    host.dataset.ferryBoats = String(markers.size);
  };

  const step = () => {
    if (document.hidden) return;
    const nowMs = Date.now();
    if (nowMs >= nextFetchAt) {
      nextFetchAt = nowMs + RETRY_MS;
      void fetchSiferrySailings(new Date(nowMs))
        .then((rows) => {
          if (destroyed) return;
          sailings = rows;
          nextFetchAt = nowMs + REFRESH_MS;
          draw(Date.now());
        })
        // Buses and terminals work without boats; try again in a minute.
        .catch(() => undefined);
    }
    draw(nowMs);
  };

  step();
  const timer = window.setInterval(step, STEP_MS);
  document.addEventListener("visibilitychange", step);

  return () => {
    destroyed = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", step);
    closePopup();
    for (const entry of markers.values()) entry.marker.remove();
    markers.clear();
    delete host.dataset.ferryBoats;
  };
}
