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
  viewCountEl.textContent = `${count} applications in view`;
}

/** Show an error as a red toast in the corner, and log the details. */
export function showError(error) {
  if (error.name === "AbortError") return; // a newer request replaced this one: not an error
  console.error(error);
  toastBody.textContent = error.message || "Something went wrong.";
  toast.show();
}

/** Escape text before putting it in popup HTML (descriptions come from public data). */
function esc(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML;
}

/** Popup for one planning application; adds the distance when a query returned one. */
export function popupHtml({ properties: p }) {
  const distance = p.distance_m != null ? `Distance: ${p.distance_m.toLocaleString()} m<br>` : "";
  return `
    <strong>${esc(p.reference)}</strong><br>
    ${esc(p.description)}<br>
    <em>${esc(p.address || "No address given")}</em><br>
    Status: ${esc(p.status)}<br>
    Received: ${esc(p.received_date)}<br>
    ${distance}`;
}
