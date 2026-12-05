import { api, qs } from "./api.js";
import { showDetails, showError } from "./ui.js";

const LAST_VISIT_KEY = "planningWatch.lastSeenAlerts";
const areaStyle = { color: "#d9741a", weight: 3, dashArray: "8 5", fillOpacity: 0.12 };
const newStyle = { radius: 9, color: "#b8560b", fillColor: "#f08c2e", fillOpacity: 0.95, weight: 3 };

// YYYY-MM-DD for n days ago
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

// date the user last pressed "Mark all as seen". First time: 30 days ago.
// localStorage can be blocked (private mode) so it falls back quietly.
function lastSeen() {
  try {
    return localStorage.getItem(LAST_VISIT_KEY) || daysAgo(30);
  } catch {
    return daysAgo(30);
  }
}

function markSeen() {
  try {
    localStorage.setItem(LAST_VISIT_KEY, daysAgo(0));
  } catch {}
}

export function setUpAlerts(map, resultsLayer) {
  if (document.body.dataset.loggedIn !== "true") return; // alerts belong to a user

  const sidebar = document.querySelector(".sidebar");
  const panel = document.getElementById("alerts-panel");
  const groupsEl = document.getElementById("alerts-groups");
  const navBtn = document.getElementById("alerts-btn");
  const badge = document.getElementById("alert-badge");
  const rangeBtns = panel.querySelectorAll("[data-range]");
  navBtn.hidden = false;

  let range = "last"; // "last" visit, "7" or "30" days

  const sinceFor = (r) => (r === "last" ? lastSeen() : daysAgo(Number(r)));

  // Badge = new applications in my areas since my last visit (one Exists query on the server)
  async function loadBadge() {
    const alerts = await api(`/api/applications/alerts/?${qs({ since: lastSeen() })}`);
    const count = alerts.features.length;
    badge.textContent = count;
    badge.hidden = count === 0;
  }

  // Draw one area and its new applications on the map and zoom to them
  function showGroupOnMap(group) {
    resultsLayer.clearLayers();
    L.geoJSON(group.area, { style: areaStyle }).addTo(resultsLayer);
    L.geoJSON(group.applications, {
      pointToLayer: (_f, latlng) => L.circleMarker(latlng, newStyle),
      onEachFeature: (feature, marker) => marker.on("click", () => showDetails(feature)),
    }).addTo(resultsLayer);
    map.fitBounds(resultsLayer.getBounds().pad(0.15), { maxZoom: 16 });
  }

  // One card per watch area. Built with createElement/textContent so data is never treated as HTML.
  function renderCard(group) {
    const apps = group.applications.features;
    const card = document.createElement("section");
    card.className = "alert-card";

    const head = document.createElement("div");
    head.className = "alert-card-head";
    const title = document.createElement("h3");
    title.textContent = group.area.properties.name;
    const count = document.createElement("span");
    count.className = apps.length ? "alert-count" : "alert-none";
    count.textContent = apps.length ? `${apps.length} new` : "Nothing new";
    head.append(title, count);
    card.append(head);

    if (!apps.length) return card;

    const list = document.createElement("ul");
    list.className = "results-list";
    for (const feature of apps) {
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
      address.textContent = `${p.address || "No address"} · ${p.received_date}`;
      button.append(pill, ref, address);
      button.addEventListener("click", () => {
        const [lng, lat] = feature.geometry.coordinates;
        map.setView([lat, lng], 16);
        showDetails(feature);
      });
      const item = document.createElement("li");
      item.append(button);
      list.append(item);
    }

    const onMap = document.createElement("button");
    onMap.type = "button";
    onMap.className = "btn btn-sm btn-outline-dark w-100 mt-2";
    onMap.textContent = "Show on map";
    onMap.addEventListener("click", () => showGroupOnMap(group));

    card.append(list, onMap);
    return card;
  }

  async function loadPanel() {
    groupsEl.replaceChildren();
    const since = sinceFor(range);
    document.getElementById("alerts-since").textContent = `Received since ${since}`;
    const data = await api(`/api/areas/alerts/?${qs({ since })}`);

    if (!data.groups.length) {
      const empty = document.createElement("p");
      empty.className = "alert-empty";
      empty.textContent = "You have no watch areas yet. Draw one and new applications inside it will show up here.";
      groupsEl.append(empty);
      return;
    }
    // areas with new applications first
    data.groups.sort((a, b) => b.applications.features.length - a.applications.features.length);
    for (const group of data.groups) groupsEl.append(renderCard(group));
  }

  function open() {
    sidebar.classList.add("showing-alerts");
    panel.hidden = false;
    navBtn.classList.add("is-active");
    loadPanel().catch(showError);
  }

  function close() {
    sidebar.classList.remove("showing-alerts");
    panel.hidden = true;
    navBtn.classList.remove("is-active");
  }

  navBtn.addEventListener("click", () => (panel.hidden ? open() : close()));
  document.getElementById("alerts-close").addEventListener("click", close);

  for (const btn of rangeBtns) {
    btn.addEventListener("click", () => {
      range = btn.dataset.range;
      rangeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      loadPanel().catch(showError);
    });
  }

  document.getElementById("alerts-seen").addEventListener("click", () => {
    markSeen();
    badge.hidden = true;
    if (range === "last") loadPanel().catch(showError);
  });

  // a new or deleted watch area changes the alerts (draw.js / watches.js fire this)
  document.addEventListener("watches:changed", () => {
    loadBadge().catch(showError);
    if (!panel.hidden) loadPanel().catch(showError);
  });

  loadBadge().catch(showError);
}