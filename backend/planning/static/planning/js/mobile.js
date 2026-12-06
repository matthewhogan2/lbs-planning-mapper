//phone layout: bottom sheet, tabs, alerts panel. The map is always visible, so you can pan and zoom while the sheet is open. 
export function setUpMobile() {
  const sidebar = document.querySelector(".sidebar");
  const handle = document.getElementById("sheet-handle");
  const tabs = document.querySelectorAll(".bottom-nav [data-tab]");
  const alertsPanel = document.getElementById("alerts-panel");
  const loggedIn = document.body.dataset.loggedIn === "true";

  // short sheet (map visible) or tall sheet (list visible)
  function setExpanded(open) {
    sidebar.classList.toggle("is-expanded", open);
    handle.setAttribute("aria-expanded", String(open));
    handle.setAttribute("aria-label", open ? "Show less" : "Show more");
  }
  handle.addEventListener("click", () => setExpanded(!sidebar.classList.contains("is-expanded")));

  function highlight(name) {
    tabs.forEach((tab) => {
      if (tab.dataset.tab === name) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
  }

  function selectTab(name) {
    highlight(name);
    const alertsOpen = !alertsPanel.hidden;

    // Alerts reuses the header button so alerts.js does all the work
    if (name === "alerts") {
      if (!alertsOpen) document.getElementById("alerts-btn").click();
      setExpanded(true);
      sidebar.scrollTop = 0;
      return;
    }
    if (alertsOpen) document.getElementById("alerts-close").click();

    if (name === "explore") {
      setExpanded(false);
      sidebar.scrollTop = 0;
    } else if (name === "watches") {
      setExpanded(true);
      document.getElementById("watches-section").scrollIntoView({ block: "start" });
    }
  }

  tabs.forEach((tab) =>
    tab.addEventListener("click", () => {
      // watch areas and alerts belong to a user
      if (!loggedIn && tab.dataset.tab !== "explore") {
        window.location.href = "/api-auth/login/?next=/";
        return;
      }
      selectTab(tab.dataset.tab);
    })
  );

  // Alerts' own "Back to map tools" button: put the tab back to Explore
  document.getElementById("alerts-close").addEventListener("click", () => highlight("explore"));

  // Tapping an application or "Show on map" in a list: drop the sheet so you can see the map
  for (const id of ["alerts-groups", "results-list"]) {
    document.getElementById(id).addEventListener("click", (event) => {
      if (event.target.closest("button")) setExpanded(false);
    });
  }

  // Copy the header's alert count onto the Alerts tab (the header button is hidden on phones)
  const badge = document.getElementById("alert-badge");
  const tabBadge = document.getElementById("tab-alert-badge");
  const syncBadge = () => {
    tabBadge.textContent = badge.textContent;
    tabBadge.hidden = badge.hidden;
  };
  new MutationObserver(syncBadge).observe(badge, { attributes: true, childList: true, characterData: true, subtree: true });
  syncBadge();
}