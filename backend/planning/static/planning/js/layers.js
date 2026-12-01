// layers.js: the base map, county outlines and the planning applications layer.

import { api, qs } from "./api.js";
import {showDetails, setViewCount, setViewMessage, showError } from "./ui.js";

// One colour per status so the map is readable at a glance
const STATUS_COLOURS = {
  PENDING: "#f0ad4e",
  GRANTED: "#5cb85c",
  REFUSED: "#d9534f",
  WITHDRAWN: "#777777",
};

const pointStyle = ({ properties }) => {
  const colour = STATUS_COLOURS[properties.status] ?? "#337ab7";
  return { radius: 6, color: colour, fillColor: colour, fillOpacity: 0.8, weight: 1 };
};

export function createMap(elementId) {
  const map = L.map(elementId).setView([53.8, -9.52], 11);

  const streets = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  //satellite imagery from Esri, with attribution to Maxar and Earthstar Geographics
  const satellite = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" }
  );

  // Layer switcher button under zoom buttons
  L.control.layers({ Streets: streets, Satellite: satellite }, null, { position: "topleft" }).addTo(map);

  return map;
}

/** County boundaries: loaded once, drawn faintly behind everything else. */
export async function addCounties(map) {
  try {
    const geojson = await api("/api/counties/");
    L.geoJSON(geojson, {
      style: { color: "#555", weight: 1, fillOpacity: 0.03 },
        onEachFeature: (feature, layer) => layer.bindTooltip(feature.properties.name),
    }).addTo(map).bringToBack();
  } catch (error) {
    showError(error);
  }
}

/**
 * Planning applications, loaded for the visible map area only.
 * Every pan/zoom asks /api/applications/?in_bbox=w,s,e,n, which PostGIS answers
 * from the GiST index. A newer request cancels the previous one (AbortController),
 * so fast panning never draws stale results.
 */
export function addApplications(map) {
  const layer = L.geoJSON(null, {
    pointToLayer: (feature, latlng) => L.circleMarker(latlng, pointStyle(feature)),
    onEachFeature: (feature, marker) => marker.on("click", () => showDetails(feature)),
  }).addTo(map);

  let controller = null;
  let timer = null;

  async function loadVisible() {
    controller?.abort();
    controller = new AbortController();
    setViewMessage("Loading applications...");
    try {
      const bbox = map.getBounds().toBBoxString(); // "west,south,east,north"
      const geojson = await api(`/api/applications/?${qs({ in_bbox: bbox })}`, {
        signal: controller.signal,
      });
      layer.clearLayers().addData(geojson);
      setViewCount(geojson.features.length);
    } catch (error) {
      if (error.name === "AbortError") return; // replaced by a newer request: nothing to show
      // Don't leave the previous area's dots on screen as if they were current
      layer.clearLayers();
      setViewMessage("Couldn't load applications. Move the map to try again.");
      showError(error);
    }
  }

  // Wait until panning settles before asking the server (debounce)
  map.on("moveend", () => {
    clearTimeout(timer);
    timer = setTimeout(loadVisible, 250);
  });
  loadVisible();
  return layer;
}
