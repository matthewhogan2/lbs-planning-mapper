# Planning Watch

Author: Matthew Hogan (C23433226)
Module: CMPU4058 Advanced Web Mapping CA2

Demo login: details are in my Brightspace submission comment

Live site: https://planningwatch.duckdns.org
Repo: https://github.com/matthewhogan2/lbs-planning-mapper (CA1 is tagged `ca1-submission`)


Map of planning applications for all 26 counties (about 25,600). You can draw an area or route you want to watch and the app shows you new applications inside it. Built with Django, PostGIS and Leaflet, deployed with Docker on DigitalOcean over HTTPS and it can be installed on your phone as a PWA.

Note: the site didn't load on eduroam during my demo but works on mobile data and home wifi.

## Screenshots

Desktop
![Desktop map](docs/screenshots/desktop.png)

Application details
![Details panel](docs/screenshots/details.png)

Alerts
![Alerts screen](docs/screenshots/alerts.png)

Phone on 4G
<img src="docs/screenshots/phone4g.png" width="260">

## Features
- Near me: uses your phone location and shows the 10 closest applications
- County filter: pick a county and only that county loads, dropdown shows how many each has
- Watch areas: draw a polygon, saved to your account, only you can see it
- Routes: draw a line and find applications within X metres of it
- Alerts: new applications in your watch areas, one card per area, last visit / 7 days / 30 days
- Details: status, dates, floor area, units, site area, link to the council plans and Street View
- PWA: install on your phone, works offline with the last data it loaded
- Phone layout: full screen map with a bottom sheet and tab bar

## Spatial queries
All run in PostGIS through GeoDjango and use the GiST spatial index.
- Nearest / Near me: ST_DistanceSphere
- Within radius: ST_DWithin
- Which county: ST_Contains
- County filter and watch areas: ST_Within
- Count per county: ST_Within in a subquery, cached on the server for 1 hour
- Route: ST_Buffer in EPSG 2157
- Alerts badge: ST_Contains in an EXISTS subquery
- Map loading: bounding box on the GiST index (`in_bbox`)

## Why I did things this way
- Routes are buffered in EPSG 2157 (Irish Grid) because it's in metres. 4326 is degrees so a 500m buffer would be the wrong size.
- 25,600 dots froze my phone so the map only loads what's on screen. It waits 250ms after you stop panning, cancels old requests, needs a county or zoom in first and draws the dots on canvas.
- County counts are a slow query so they're cached on the server for an hour. I first used cache_page but that made the phone keep the old counts so I changed it to server only.
- Each council numbers its own applications so references are stored like `MAYO-24/123`.
- Plans are the architects copyright so I link to the council page instead of copying them.
- Applicant names aren't downloaded, better for privacy.
- PWA instead of Cordova, installs from the browser and gets GPS over HTTPS without an app store.

## Tech
- PostgreSQL 16 + PostGIS 3.4
- Python 3.12, Django 5, GeoDjango, Django REST Framework, djangorestframework-gis
- Leaflet + Leaflet.draw, Bootstrap 5, plain JS modules (fetch, async/await)
- Docker Compose, gunicorn, Caddy (auto HTTPS), DigitalOcean, DuckDNS

## Deployment
Live site runs on a DigitalOcean droplet with `docker-compose.prod.yml`:
- db: PostGIS
- web: Django on gunicorn, runs migrations and collectstatic on start
- caddy: in front on ports 80/443, gets the HTTPS certificate automatically

Secrets are in a `.env` on the server, not in git. To deploy I merge to main, pull on the server and run `docker compose -f docker-compose.prod.yml up -d --build`.

![System diagram](image_sys_diagram.png)

## Run locally
1. `git clone https://github.com/matthewhogan2/lbs-planning-mapper` then `cd lbs-planning-mapper`
2. `cp .env.example .env` and change the `change-me` values
3. `docker compose up -d --build`
4. `sh scripts/download_data.sh`
5. `docker compose exec web python manage.py load_counties data/counties.geojson`
6. `docker compose exec web sh -c 'python manage.py load_applications data/*_applications.geojson --clear'`
7. `docker compose exec web python manage.py createsuperuser`
8. Open http://localhost:8000

## How to use it
- Dots: green granted, amber pending, red refused, grey withdrawn
- Pick a county or zoom in to load applications, click a dot for details
- Near me finds the 10 closest to you
- Log in to draw watch areas and routes, they're private to you
- Alerts shows new applications in your watch areas, try 30 days to see more
- On iPhone: Safari > Share > Add to Home Screen

## API
- `GET /api/applications/`: list, filter by in_bbox, county, status (no login)
- `POST, PATCH, DELETE /api/applications/<id>/`: create, edit, delete (admin only)
- `GET /api/applications/nearest/`: nearest N (no login)
- `GET /api/applications/within/`: within X km (no login)
- `GET /api/applications/alerts/`: new applications in my areas (login)
- `GET /api/counties/`: boundaries and counts (no login)
- `GET /api/counties/locate/`: which county (no login)
- `GET, POST, DELETE /api/routes/`: my routes (login)
- `GET /api/routes/<id>/nearby/`: applications near a route (login)
- `GET, POST, DELETE /api/areas/`: my watch areas (login)
- `GET /api/areas/<id>/applications/`: applications in an area (login)
- `GET /api/areas/alerts/`: new applications grouped by area (login)

Errors all come back the same way e.g.
`{"error": "That point is outside Ireland. Click somewhere on the island.", "field": "lat", "status": 400}`
- 400 = bad input
- 403 = not logged in or not yours
- 404 = not found

## Tests
`docker compose exec web python manage.py test planning`

31 tests on a small Westport fixture with known distances. Covers the spatial queries, filters, permissions (can't see other users areas), error format, alerts, PWA files and the data loader.

## Database
- PlanningApplication: reference, description, address, app_type, status, received_date, decision_date, details_url, floor_area_m2, residential_units, site_area_ha, location (Point)
- County: name, boundary (MultiPolygon)
- Route: name, path (LineString), owner
- AreaOfInterest: name, area (Polygon), owner

All geometry fields have a GiST index.

## Limitations / next steps
- Only the newest 1,000 applications per county are loaded
- Alerts are only as new as the last data download, next step is a weekly sync and email alerts
- Some NPAD fields are blank so details can say "Not given"
- No clustering yet so you need to pick a county or zoom in
- Would like to add address search and a county map coloured by grant/refusal rate

## AI use
I used an AI assistant to help with certain parts of the code. The design decisions, testing, debugging and deployment are my own work.

## Data sources
- Planning applications: National Planning Application Database (NPAD), Department of Housing, Local Government and Heritage, CC BY 4.0
- County boundaries: Tailte Éireann, CC BY 4.0
- Map tiles: OpenStreetMap contributors, Esri