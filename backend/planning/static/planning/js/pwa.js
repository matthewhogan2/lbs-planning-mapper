// pwa.js: makes Planning Watch an installable app (PWA).
// Registers the service worker, shows an Install button where the browser supports it,
// and tells the user when they go offline.

import { showError } from "./ui.js";

export function setUpPwa() {
  // Service worker: caches the app so it opens offline (see /sw.js)
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("Service worker not registered", error);
    });
  }

  // Install button: Chrome/Edge/Android fire beforeinstallprompt when the app can be installed.
  // (On iPhone there's no prompt: Share > Add to Home Screen instead.)
  const installBtn = document.getElementById("install-btn");
  let installPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // keep it for our own button instead of the browser's mini bar
    installPrompt = event;
    installBtn.hidden = false;
  });

  installBtn.addEventListener("click", async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installBtn.hidden = true;
  });

  window.addEventListener("appinstalled", () => {
    installBtn.hidden = true;
  });

  // Offline: the app still opens, but new searches need a connection
  window.addEventListener("offline", () => {
    showError(new Error("You're offline. Saved data still shows, but new searches need a connection."));
  });
}
