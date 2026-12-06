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
  const map = L.map(elementId, { preferCanvas: true }).setView([53.8, -9.52], 11);  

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

/*
 County boundaries: loaded once, drawn faintly behind everything else also fills the county dropdown. Picking one zooms to it and tells the
 applications layer to only show that county (?county=, ST_Within on the server).
 */
export async function addCounties(map) {
  const select = document.getElementById("county-filter");
  const layersByName = {}; // county name -> its outline, so we can zoom to it

  try {
    const geojson = await api("/api/counties/");
    L.geoJSON(geojson, {
      style: { color: "#555", weight: 1, fillOpacity: 0.03 },
      onEachFeature: (feature, layer) => {
        const { name, application_count } = feature.properties;
        layer.bindTooltip(`${name}: ${application_count.toLocaleString()} applications`);
        layersByName[name] = layer;
        // only offer counties we actually have data for
        if (application_count > 0) {
          select.add(new Option(`${name} (${application_count.toLocaleString()})`, name));
        }
      },
    }).addTo(map).bringToBack();
  } catch (error) {
    showError(error);
  }

    select.addEventListener("change", () => {
    const name = select.value; // "" means all counties
    // jump no animation first so the map is already showing the county when the dots load faster
    if (name) map.fitBounds(layersByName[name].getBounds(), { animate: false });
    document.dispatchEvent(new CustomEvent("county:changed", { detail: name }));
  });
}

/**
 * Planning applications, loaded for the visible map area only.
 * Every pan/zoom asks /api/applications/?in_bbox=w,s,e,n, which PostGIS answers
 * from the GiST index. A newer request cancels the previous one (AbortController),
 * so fast panning never draws stale results.
 */


const MIN_ZOOM = 10; // below this, "All counties" shows nothing

export function addApplications(map) {
  const layer = L.geoJSON(null, {
    pointToLayer: (feature, latlng) => L.circleMarker(latlng, pointStyle(feature)),
    onEachFeature: (feature, marker) => marker.on("click", () => showDetails(feature)),
  }).addTo(map);

  let controller = null;
  let timer = null;
  let county = ""; // set by the county dropdown, "" = all counties

  async function loadVisible() {
    controller?.abort();

    // With no county picked, zoomed out over Ireland would mean ~26,000 dots and a frozen phone,
    // so only load once you're zoomed in (or a county is picked, which caps it at that county)
    if (!county && map.getZoom() < MIN_ZOOM) {
      layer.clearLayers();
      setViewMessage("Zoom in or pick a county to see applications");
      return;
    }

    controller = new AbortController();
    setViewMessage("Loading applications...");
    try {
      const bbox = map.getBounds().toBBoxString(); // "west,south,east,north"
      const params = { in_bbox: bbox };
      if (county) params.county = county;
      const geojson = await api(`/api/applications/?${qs(params)}`, {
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

//load straight away
  document.addEventListener("county:changed", (event) => {
    county = event.detail;
    clearTimeout(timer);
    loadVisible();
  });

  // Wait until panning settles before asking the server (debounce)
  map.on("moveend", () => {
    clearTimeout(timer);
    timer = setTimeout(loadVisible, 250);
  });
  loadVisible();
  return layer;
}

//ring around the selected application it pulses so it stands out from the other dots
export function addSelectionHighlight(map) {
  const ring = L.layerGroup().addTo(map);
  const svg = L.svg();

  document.addEventListener("details:shown", (event) => {
    const [lng, lat] = event.detail.geometry.coordinates;
    ring.clearLayers();
    L.circleMarker([lat, lng], {
      renderer: svg, radius: 14, color: "#0f1f33", weight: 4, fill: false, className: "selected-ring",
      interactive: false,
    }).addTo(ring);
  });
  document.addEventListener("details:hidden", () => ring.clearLayers());
}
