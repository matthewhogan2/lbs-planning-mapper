import { api } from "./api.js";
import { showResults } from "./draw.js";
import { showError } from "./ui.js";

const areaStyle = { color: "#d9741a", weight: 3, dashArray: "8 5", fillOpacity: 0.15 };

export function setUpWatches(map, resultsLayer) {
  if (document.body.dataset.loggedIn !== "true") return; //watch areas belong to a user

  const section = document.getElementById("watches-section");
  const list = document.getElementById("watches-list");
  section.hidden = false;

  // Show one saved area: draw it, then list the applications inside it
  async function showArea(area) {
    resultsLayer.clearLayers();
    L.geoJSON(area, { style: areaStyle }).addTo(resultsLayer);
    const applications = await api(`/api/areas/${area.id}/applications/`);
    showResults(map, resultsLayer, applications, area.properties.name, "inside this area");
  }

  async function deleteArea(area) {
    if (!confirm(`Delete the watch area "${area.properties.name}"?`)) return;
    await api(`/api/areas/${area.id}/`, { method: "DELETE" });
    resultsLayer.clearLayers();
    document.getElementById("results-section").hidden = true;
    document.dispatchEvent(new Event("watches:changed")); // reloads this list and the alerts
  }

  async function loadWatches() {
    const areas = await api("/api/areas/");
    list.replaceChildren();

    if (!areas.features.length) {
      const empty = document.createElement("li");
      empty.className = "watch-empty";
      empty.textContent = "No watch areas yet. Draw one above.";
      list.append(empty);
      return;
    }

    for (const area of areas.features) {
      const show = document.createElement("button");
      show.type = "button";
      show.className = "watch-show";
      show.textContent = area.properties.name;
      show.addEventListener("click", () => showArea(area).catch(showError));

      const del = document.createElement("button");
      del.type = "button";
      del.className = "watch-delete";
      del.textContent = "Delete";
      del.setAttribute("aria-label", `Delete ${area.properties.name}`);
      del.addEventListener("click", () => deleteArea(area).catch(showError));

      const item = document.createElement("li");
      item.append(show, del);
      list.append(item);
    }
  }

  const refresh = () => loadWatches().catch(showError);
  document.addEventListener("watches:changed", refresh); // fired after saving or deleting an area
  refresh();
}