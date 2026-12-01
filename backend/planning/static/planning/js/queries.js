// queries.js: the sidebar spatial queries. Pick a tool, then click the map.

import { api, qs } from "./api.js";
import {showDetails, setStatus, showError } from "./ui.js";

const highlight = { radius: 8, color: "#000", fillColor: "#ffd43b", fillOpacity: 0.9, weight: 2 };

export function setUpQueries(map) {
  const results = L.layerGroup().addTo(map); // clicked point + highlighted results
  let pendingQuery = null; // set by a form, run by the next map click

  const arm = (run, message) => {
    pendingQuery = run;
    setStatus(message);
  };

  const showApplications = (geojson, label) => {
    const layer = L.geoJSON(geojson, {
      pointToLayer: (_feature, latlng) => L.circleMarker(latlng, highlight),
      onEachFeature: (feature, marker) => marker.on("click", () => showDetails(feature))
    }).addTo(results);
    setStatus(`${label}: ${geojson.features.length} found.`);
    if (geojson.features.length) map.fitBounds(layer.getBounds().pad(0.3), { maxZoom: 15 });
  };

  // Tool forms ------------------------------------------------------------
  document.getElementById("nearest-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const n = document.getElementById("nearest-n").value;
    arm(async ({ lat, lng }) => {
      const geojson = await api(`/api/applications/nearest/?${qs({ lat, lng, n })}`);
      showApplications(geojson, `Nearest ${n} applications`);
    }, "Click the map to find the nearest applications...");
  });

  document.getElementById("within-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const km = document.getElementById("within-km").value;
    arm(async ({ lat, lng }) => {
      const geojson = await api(`/api/applications/within/?${qs({ lat, lng, km })}`);
      showApplications(geojson, `Applications within ${km} km`);
    }, "Click the map to search within a radius...");
  });

  document.getElementById("locate-form").addEventListener("submit", (event) => {
    event.preventDefault();
    arm(async ({ lat, lng }) => {
      const county = await api(`/api/counties/locate/?${qs({ lat, lng })}`);
      setStatus(`That point is in ${county.name}.`);
    }, "Click the map to find its county...");
  });

  document.getElementById("clear-results").addEventListener("click", () => {
    results.clearLayers();
    pendingQuery = null;
    setStatus("");
  });

  // The one map click handler every tool shares ---------------------------
  map.on("click", async ({ latlng }) => {
    if (!pendingQuery) return; // no tool armed: an ordinary click
    const run = pendingQuery;
    pendingQuery = null;
    results.clearLayers();
    L.circleMarker(latlng, { radius: 5, color: "#000", weight: 2, fillOpacity: 0 }).addTo(results);
    setStatus("Searching...");
    try {
      await run({ lat: latlng.lat.toFixed(6), lng: latlng.lng.toFixed(6) });
    } catch (error) {
      setStatus("");
      showError(error);
    }
  });
}
