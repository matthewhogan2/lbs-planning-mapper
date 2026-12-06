//phone layout: bottom sheet, tabs, alerts panel. The map is always visible, so you can pan and zoom while the sheet is open. 
export function setUpMobile() {
  const sidebar = document.querySelector(".sidebar");
  const handle = document.getElementById("sheet-handle");
  const tabs = document.querySelectorAll(".bottom-nav [data-tab]");
  const alertsPanel = document.getElementById("alerts-panel");
  const moreTools = document.querySelector(".more-tools");
  const loggedIn = document.body.dataset.loggedIn === "true";

  // "peek" = map only, "half" = tools visible, "expanded" = tall list
  function setSheet(size) {
    sidebar.classList.toggle("is-peek", size === "peek");
    sidebar.classList.toggle("is-expanded", size === "expanded");
    handle.setAttribute("aria-expanded", String(size !== "peek"));
    handle.setAttribute("aria-label", size === "expanded" ? "Show less" : "Show more");
  }

  // Tapping the handle: peek -> half -> expanded -> half
  handle.addEventListener("click", () => {
    if (sidebar.classList.contains("is-peek")) setSheet("half");
    else if (sidebar.classList.contains("is-expanded")) setSheet("half");
    else setSheet("expanded");
  });

  function highlight(name) {
    tabs.forEach((tab) => {
      if (tab.dataset.tab === name) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
  }

  function selectTab(name) {
    highlight(name);
    moreTools.open = false; // fold the old query forms away when switching tabs
    const alertsOpen = !alertsPanel.hidden;

    // Alerts reuses the header button so alerts.js does all the work
    if (name === "alerts") {
      if (!alertsOpen) document.getElementById("alerts-btn").click();
      setSheet("expanded");
      sidebar.scrollTop = 0;
      return;
    }
    if (alertsOpen) document.getElementById("alerts-close").click();
    sidebar.scrollTop = 0;

    if (name === "explore") setSheet("peek"); // just the map
    else if (name === "watches") setSheet("half"); // county, the three buttons and my watch areas
  }

  tabs.forEach((tab) =>
    tab.addEventListener("click", () => {
      // alerts belong to a user
      if (!loggedIn && tab.dataset.tab === "alerts") {
        window.location.href = "/api-auth/login/?next=/";
        return;
      }
      selectTab(tab.dataset.tab);
    })
  );

  // Alerts' own "Back to map tools" button: back to the tools
  document.getElementById("alerts-close").addEventListener("click", () => highlight("watches"));

  // Tapping an application or "Show on map" in a list: drop the sheet so you can see the map
  for (const id of ["alerts-groups", "results-list"]) {
    document.getElementById(id).addEventListener("click", (event) => {
      if (event.target.closest("button")) setSheet("peek");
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

  setSheet("peek"); // opens on Explore: map only
}