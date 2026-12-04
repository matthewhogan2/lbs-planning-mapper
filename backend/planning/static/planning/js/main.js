// main.js: entry point. Builds the map and wires the modules together.

import { addApplications, addCounties, createMap } from "./layers.js";
import { setUpQueries } from "./queries.js";
import { setUpDrawing } from "./draw.js";

const map = createMap("map");
addCounties(map);
addApplications(map);
setUpQueries(map);
setUpDrawing(map);
