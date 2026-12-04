// locate.js: Near Me. Uses the phone's (or laptop's) location to find the
// nearest planning applications. Works without logging in.

import { api, qs } from "./api.js";
import { showResults } from "./draw.js";
import { setStatus, showError } from "./ui.js";

const NEAREST_COUNT = 10;

export function setUpNearMe(map, resultsLayer) {
  const button = document.getElementById("near-me-btn");

  if (!("geolocation" in navigator)) {
    button.disabled = true;
    button.title = "Your browser can't share its location";
    return;
  }

  button.addEventListener("click", () => {
    setStatus("Finding your location...");
    button.disabled = true;

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const lat = coords.latitude;
          const lng = coords.longitude;

          // "You are here" marker, then the nearest applications around it
          resultsLayer.clearLayers();
          L.circleMarker([lat, lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 })
            .bindTooltip("You are here")
            .addTo(resultsLayer);

          const nearest = await api(
            `/api/applications/nearest/?${qs({ lat: lat.toFixed(6), lng: lng.toFixed(6), n: NEAREST_COUNT })}`
          );
          showResults(map, resultsLayer, nearest, "Near you", `closest to your location`);
        } catch (error) {
          setStatus("");
          showError(error); // e.g. "That point is outside Ireland" if you test from abroad
        } finally {
          button.disabled = false;
        }
      },
      (error) => {
        button.disabled = false;
        setStatus("");
        const messages = {
          1: "Location permission was denied. Allow location for this site to use Near Me.",
          2: "Your location isn't available right now.",
          3: "Finding your location took too long. Try again.",
        };
        showError(new Error(messages[error.code] || "Couldn't get your location."));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}
