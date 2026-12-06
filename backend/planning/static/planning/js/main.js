import { addApplications, addCounties, addSelectionHighlight, createMap } from "./layers.js";
import { setUpQueries } from "./queries.js";
import { setUpDrawing } from "./draw.js";
import { setUpWatches } from "./watches.js";
import { setUpNearMe } from "./locate.js";
import { setUpPwa } from "./pwa.js";
import { setUpAlerts } from "./alerts.js";
import { setUpMobile } from "./mobile.js";

const map = createMap("map");
addCounties(map);
addApplications(map);
setUpQueries(map);

//one layer shared by drawing, saved areas and alerts, so Clear removes them all.
//added last so the highlighted results sit on top of the normal dots.
const resultsLayer = L.featureGroup().addTo(map);
setUpDrawing(map, resultsLayer);
setUpWatches(map, resultsLayer);
setUpNearMe(map, resultsLayer);
setUpAlerts(map, resultsLayer);
addSelectionHighlight(map); 

setUpPwa();
setUpMobile();
