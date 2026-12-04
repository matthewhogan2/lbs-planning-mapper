import { api, qs } from "./api.js";
import { showResults } from "./draw.js";
import { showError } from "./ui.js";

const LAST_VISIT_KEY = "planningWatch.lastSeenAlerts";
const areaStyle = { color: "#d9741a", weight: 3, dashArray: "8 5", fillOpacity: 0.15 };

//date the user last opened their alerts (YYYY-MM-DD). First time: 30 days ago.
//localStorage can be blocked (private mode) so it falls back quietly.
function lastSeen() {
  try {
    const saved = localStorage.getItem(LAST_VISIT_KEY);
    if (saved) return saved;
  } catch {}
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function markSeen() {
  try {
    localStorage.setItem(LAST_VISIT_KEY, new Date().toISOString().slice(0, 10));
  } catch {}
}

export function setUpWatches(map, resultsLayer) {
  if (document.body.dataset.loggedIn !== "true") return; //watch areas belong to a user

  const section = document.getElementById("watches-section");
  const list = document.getElementById("watches-list");
  const alertsBtn = document.getElementById("alerts-btn");
  const badge = document.getElementById("alert-badge");
  section.hidden = false;
  alertsBtn.hidden = false;

  let alerts = { features: [] };
  let since = lastSeen();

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
    refresh();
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

  // Badge = number of new applications inside my areas since I last looked
  async function loadAlerts() {
    alerts = await api(`/api/applications/alerts/?${qs({ since })}`);
    const count = alerts.features.length;
    badge.textContent = count;
    badge.hidden = count === 0;
  }

  alertsBtn.addEventListener("click", () => {
    resultsLayer.clearLayers();
    showResults(map, resultsLayer, alerts, "New in your watch areas", `received since ${since}`);
    markSeen();
    badge.hidden = true;
  });

  function refresh() {
    loadWatches().catch(showError);
    loadAlerts().catch(showError);
  }

  document.addEventListener("watches:changed", refresh); // fired by draw.js after saving an area
  refresh();
}