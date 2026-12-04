import "maplibre-gl/dist/maplibre-gl.css";

let loaded = false;

/** Side-effect import above; call once before creating a map. */
export function ensureMaplibreCss(): void {
  loaded = true;
  void loaded;
}