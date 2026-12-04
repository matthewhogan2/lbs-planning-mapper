import { api } from "./api.js";
import { setStatus, showDetails, showError } from "./ui.js";

const ROUTE_BUFFER_M = 500; // how far either side of a route to search

const shapeStyle = { color: "#d9741a", weight: 3, dashArray: "8 5", fillOpacity: 0.15 };
const resultStyle = { radius: 8, color: "#0f1f33", fillColor: "#ffd43b", fillOpacity: 0.9, weight: 2 };

export function setUpDrawing(map, drawnLayer) {
  const areaBtn = document.getElementById("draw-area-btn");
  const routeBtn = document.getElementById("draw-route-btn");
  const hint = document.getElementById("draw-hint");

  // Clear drawing (works logged out too, e.g. after Near Me): remove the shape, buffer and results, and hide the list
  document.getElementById("clear-drawing").addEventListener("click", () => {
    drawnLayer.clearLayers();
    document.getElementById("results-section").hidden = true;
    setStatus("");
  });

  // Areas and routes belong to a user, so drawing needs a login
  const loggedIn = document.body.dataset.loggedIn === "true";
  if (!loggedIn) {
    areaBtn.disabled = true;
    routeBtn.disabled = true;
    hint.textContent = "Log in to draw watch areas and routes.";
    return;
  }


  let mode = null; // "area" or "route", set when a button is clicked

  // Leaflet.draw tools, started from our own buttons instead of its toolbar
  const polygonTool = new L.Draw.Polygon(map, { shapeOptions: shapeStyle, showArea: false });
  const lineTool = new L.Draw.Polyline(map, { shapeOptions: shapeStyle });

  areaBtn.addEventListener("click", () => {
    mode = "area";
    lineTool.disable();
    polygonTool.enable();
    hint.textContent = "Click to add corners. Click the first point to finish.";
  });

  routeBtn.addEventListener("click", () => {
    mode = "route";
    polygonTool.disable();
    lineTool.enable();
    hint.textContent = "Click along the route. Click the last point again to finish.";
  });

  // Fired by Leaflet.draw when a shape is finished
  map.on(L.Draw.Event.CREATED, async ({ layer }) => {
    hint.textContent = "";
    drawnLayer.clearLayers();
    drawnLayer.addLayer(layer);

    const name = prompt("Name this " + (mode === "area" ? "watch area" : "route"), "")?.trim()
      || (mode === "area" ? "My watch area" : "My route");

    // The API takes a GeoJSON Feature: the drawn geometry plus a name
    const feature = layer.toGeoJSON();
    feature.properties = { name };

    setStatus("Searching...");
    try {
      if (mode === "area") {
        const saved = await api("/api/areas/", { method: "POST", body: feature });
        const applications = await api(`/api/areas/${saved.id}/applications/`);
        showResults(map, drawnLayer, applications, name, "inside this area");
        document.dispatchEvent(new Event("watches:changed")); // refresh My watch areas + alerts
      } 
      else {
        const saved = await api("/api/routes/", { method: "POST", body: feature });
        const result = await api(`/api/routes/${saved.id}/nearby/?m=${ROUTE_BUFFER_M}`);
        // Draw the corridor that was searched, so the user can see the buffer
        L.geoJSON(result.buffer, { style: { ...shapeStyle, dashArray: null, weight: 1 } }).addTo(drawnLayer);
        showResults(map, drawnLayer, result.applications, name, `within ${ROUTE_BUFFER_M} m of this route`);
      }
    } catch (error) {
      setStatus("");
      showError(error);
    }
  });



}

/** Highlight the results on the map and list them in the sidebar. */
export function showResults(map, drawnLayer, geojson, name, where) {
  const count = geojson.features.length;
  setStatus(`${name}: ${count} found.`);

  L.geoJSON(geojson, {
    pointToLayer: (_feature, latlng) => L.circleMarker(latlng, resultStyle),
    onEachFeature: (feature, marker) => marker.on("click", () => showDetails(feature)),
  }).addTo(drawnLayer);
  
const bounds = drawnLayer.getBounds();
if (bounds.isValid()) map.fitBounds(bounds.pad(0.2), { maxZoom: 16 }); // nothing to zoom to if empty

  // Sidebar list: built with createElement/textContent so data is never treated as HTML
  document.getElementById("results-title").textContent = name;
  document.getElementById("results-count").textContent = `${count} applications ${where}`;
  const list = document.getElementById("results-list");
  list.replaceChildren();

  for (const feature of geojson.features) {
    const p = feature.properties;
    const button = document.createElement("button");
    button.type = "button";

    const pill = document.createElement("span");
    pill.className = `status-pill ${p.status.toLowerCase()}`;
    pill.textContent = p.status;
    const ref = document.createElement("span");
    ref.className = "result-ref";
    ref.textContent = p.reference;
    const address = document.createElement("span");
    address.className = "result-address";
    address.textContent = p.address || "No address given";

    button.append(pill, ref, address);
    button.addEventListener("click", () => {
      const [lng, lat] = feature.geometry.coordinates;
      map.panTo([lat, lng]);
      showDetails(feature);
    });

    const item = document.createElement("li");
    item.append(button);
    list.append(item);
  }

  document.getElementById("results-section").hidden = false;
}