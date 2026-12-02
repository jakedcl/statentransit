let leafletCssLoaded = false;

export function ensureLeafletCss() {
  if (leafletCssLoaded || typeof document === "undefined") return;
  leafletCssLoaded = true;
  const existing = document.querySelector('link[data-leaflet-css="1"]');
  if (existing) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  link.dataset.leafletCss = "1";
  document.head.appendChild(link);
}