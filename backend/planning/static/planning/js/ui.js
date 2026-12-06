// ui.js: small DOM helpers (status line, toasts, popups). No map or API logic here.

const statusEl = document.getElementById("query-status");
const viewCountEl = document.getElementById("view-count");
const toastEl = document.getElementById("error-toast");
const toastBody = toastEl.querySelector(".toast-body");
const toast = bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 5000 });

/** Result of the last spatial query (or a hint about what to click). */
export function setStatus(text) {
  statusEl.textContent = text;
}

/** How many applications are loaded for the visible map area. */
export function setViewCount(count) {

  if (count === 0){
    viewCountEl.textContent = 'No applications here! try zooming out';
  }

  else {
    viewCountEl.textContent = `${count} applications in view`; 
  }

}

/** Show an error as a red toast in the corner, and log the details. */
export function showError(error) {
  if (error.name === "AbortError") return; // a newer request replaced this one: not an error
  console.error(error);
  toastBody.textContent = error.message || "Something went wrong.";
  toast.show();
}

/** Any other message for the in-view line, e.g. while loading or after a failed load. */
export function setViewMessage(text) {
  viewCountEl.textContent = text;
}


export function showDetails(feature) {
  const { properties: p, geometry } = feature;
  const [lng, lat] = geometry.coordinates; // GeoJSON order is [lng, lat]
  const pill = document.getElementById("detail-status");
  const panel = document.getElementById("detail-panel");

  const setText = (id, text) => {
    document.getElementById(id).textContent = text;
  };

  setText("detail-ref", p.reference);
  setText("detail-address", p.address || "No address given");
  setText("detail-type", p.app_type);
  setText("detail-received", p.received_date);
  setText("detail-decision", p.decision_date ?? "Not decided");
  setText("detail-distance", p.distance_m != null ? `${p.distance_m.toLocaleString()} m` : "Not measured");
  setText("detail-description", p.description);
  setText("detail-floor-area", p.floor_area_m2 != null ? `${p.floor_area_m2.toLocaleString()} m²` : "Not given");
  setText("detail-units", p.residential_units ?? "Not given");
  setText("detail-site-area", p.site_area_ha != null ? `${p.site_area_ha} ha` : "Not given");

  // Link to the council's page for this application (plans and drawings), when NPAD has one
  const plans = document.getElementById("detail-plans");
  plans.href = p.details_url || "#";
  plans.hidden = !p.details_url;

  pill.textContent = p.status;
  pill.className = `status-pill ${p.status.toLowerCase()}`;

  //street view link
  document.getElementById("detail-streetview").href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;

  //show the panel
  panel.classList.add("is-open");
  panel.setAttribute("aria-hidden", "false");

  //tell the map which one is selected so it can ring 
  document.dispatchEvent(new CustomEvent("details:shown", { detail: feature }));

}

//panel slides out of view, and is hidden from screen readers
export function hideDetails() {
  const panel = document.getElementById("detail-panel");

  panel.classList.remove("is-open");
  panel.setAttribute("aria-hidden", "true");
  
  document.dispatchEvent(new Event("details:hidden"));
}

//runs when ui loads, so the close button works
document.getElementById("detail-close").addEventListener("click", hideDetails);