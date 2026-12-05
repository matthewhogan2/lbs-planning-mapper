"""
API tests for the spatial endpoints.

Run with:  docker compose exec web python manage.py test planning
Each test builds a small fixture around Westport, Co. Mayo, so no download is needed.
"""
from datetime import date

from django.contrib.auth import get_user_model
from django.contrib.gis.geos import MultiPolygon, Point, Polygon
from rest_framework.test import APITestCase

from planning.models import AreaOfInterest, County, PlanningApplication

WESTPORT = (-9.52, 53.80)  # lng, lat


def make_app(ref, lng, lat, status="PENDING", received=date(2026, 1, 10)):
    return PlanningApplication.objects.create(
        reference=ref,
        description=f"Application {ref}",
        address="Westport, Co. Mayo",
        status=status,
        received_date=received,
        location=Point(lng, lat, srid=4326),
    )


class SpatialApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        # Rough box around Mayo is enough for "which county" tests
        mayo = Polygon.from_bbox((-10.3, 53.4, -8.6, 54.35))
        County.objects.create(name="Mayo", boundary=MultiPolygon(mayo, srid=4326))

        # ~0 m, ~700 m, ~2.2 km and ~33 km from Westport
        cls.a = make_app("A", -9.52, 53.80, status="GRANTED")
        cls.b = make_app("B", -9.51, 53.80)
        cls.c = make_app("C", -9.52, 53.82, status="REFUSED")
        cls.far = make_app("FAR", -9.30, 54.07)

        cls.user = get_user_model().objects.create_user("tester", password="pw-12345-test")
        cls.admin = get_user_model().objects.create_user("boss", password="pw-12345-test", is_staff=True)

    # --- list + filters -------------------------------------------------
    def test_list_is_geojson(self):
        res = self.client.get("/api/applications/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["type"], "FeatureCollection")
        self.assertEqual(len(res.data["features"]), 4)

    def test_status_filter(self):
        res = self.client.get("/api/applications/?status=granted")
        refs = [f["properties"]["reference"] for f in res.data["features"]]
        self.assertEqual(refs, ["A"])

    def test_bad_status_is_400(self):
        res = self.client.get("/api/applications/?status=banana")
        self.assertEqual(res.status_code, 400)


    def test_county_filter(self):
        #small county around A, B and C but not FAR
        box = Polygon.from_bbox((-9.53, 53.79, -9.50, 53.83))
        County.objects.create(name="Westport", boundary=MultiPolygon(box, srid=4326))

        res = self.client.get("/api/applications/?county=westport")  # lowercase on purpose
        refs = [f["properties"]["reference"] for f in res.data["features"]]
        self.assertEqual(sorted(refs), ["A", "B", "C"])

    def test_counties_say_how_many_applications_are_inside(self):
        res = self.client.get("/api/counties/")
        counts = {f["properties"]["name"]: f["properties"]["application_count"] for f in res.data["features"]}
        self.assertEqual(counts, {"Mayo": 4})

    def test_unknown_county_is_400(self):
        res = self.client.get("/api/applications/?county=Narnia")
        self.assertEqual(res.status_code, 400)


    # --- query 1: nearest ------------------------------------------------
    def test_nearest_orders_by_distance(self):
        res = self.client.get("/api/applications/nearest/?lat=53.80&lng=-9.52&n=3")
        self.assertEqual(res.status_code, 200)
        props = [f["properties"] for f in res.data["features"]]
        self.assertEqual([p["reference"] for p in props], ["A", "B", "C"])
        distances = [p["distance_m"] for p in props]
        self.assertEqual(distances, sorted(distances))
        self.assertLess(distances[0], 5)
        self.assertTrue(600 < distances[1] < 750)

    def test_nearest_rejects_point_outside_ireland(self):
        res = self.client.get("/api/applications/nearest/?lat=40&lng=-9.52")
        self.assertEqual(res.status_code, 400)
        self.assertIn("outside Ireland", res.data["error"])

    # --- query 2: within radius -----------------------------------------
    def test_within_radius(self):
        res = self.client.get("/api/applications/within/?lat=53.80&lng=-9.52&km=1")
        refs = [f["properties"]["reference"] for f in res.data["features"]]
        self.assertEqual(refs, ["A", "B"])

    # --- query 3: locate county -----------------------------------------
    def test_locate_county(self):
        res = self.client.get("/api/counties/locate/?lat=53.80&lng=-9.52")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["name"], "Mayo")

    def test_locate_outside_any_county_is_404(self):
        res = self.client.get("/api/counties/locate/?lat=52.0&lng=-7.0")
        self.assertEqual(res.status_code, 404)

    # --- query 4: route buffer ------------------------------------------
    def test_routes_need_login(self):
        res = self.client.get("/api/routes/")
        self.assertEqual(res.status_code, 403)

    def test_route_nearby(self):
        self.client.force_authenticate(self.user)
        route = {
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": [[-9.53, 53.80], [-9.50, 53.80]]},
            "properties": {"name": "Test route"},
        }
        created = self.client.post("/api/routes/", route, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        res = self.client.get(f"/api/routes/{created.data['id']}/nearby/?m=500")
        self.assertEqual(res.status_code, 200)
        refs = [f["properties"]["reference"] for f in res.data["applications"]["features"]]
        self.assertEqual(sorted(refs), ["A", "B"])
        self.assertEqual(res.data["buffer"]["type"], "Polygon")

    # --- query 5: area contains -----------------------------------------
    def test_area_applications(self):
        self.client.force_authenticate(self.user)
        area = {
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [[
                [-9.53, 53.79], [-9.50, 53.79], [-9.50, 53.81], [-9.53, 53.81], [-9.53, 53.79]]]},
            "properties": {"name": "Westport town"},
        }
        created = self.client.post("/api/areas/", area, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        res = self.client.get(f"/api/areas/{created.data['id']}/applications/")
        refs = sorted(f["properties"]["reference"] for f in res.data["features"])
        self.assertEqual(refs, ["A", "B"])

    # --- viewport loading -----------------------------------------------
    def test_in_bbox_returns_only_visible_points(self):
        # Box around Westport town only: excludes FAR (~33 km away)
        res = self.client.get("/api/applications/?in_bbox=-9.6,53.75,-9.45,53.85")
        refs = sorted(f["properties"]["reference"] for f in res.data["features"])
        self.assertEqual(refs, ["A", "B", "C"])

    # --- consistent error format ----------------------------------------
    def test_validation_error_shape(self):
        res = self.client.get("/api/applications/within/?lat=53.8&lng=-9.52&km=500")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["field"], "km")
        self.assertEqual(res.data["status"], 400)
        self.assertIn("between", res.data["error"])

    def test_not_found_error_shape(self):
        res = self.client.get("/api/counties/locate/?lat=52.0&lng=-7.0")
        self.assertEqual(res.data["error"], "That point isn't inside any loaded county.")
        self.assertNotIn("field", res.data)

    def test_auth_error_shape(self):
        res = self.client.get("/api/areas/")
        self.assertEqual(res.status_code, 403)
        self.assertIn("error", res.data)

    # --- write permissions ----------------------------------------------
    def test_normal_user_cannot_edit_applications(self):
        self.client.force_authenticate(self.user)
        res = self.client.patch(f"/api/applications/{self.a.pk}/", {"description": "hacked"}, format="json")
        self.assertEqual(res.status_code, 403)
        self.a.refresh_from_db()
        self.assertEqual(self.a.description, "Application A")

    def test_normal_user_cannot_delete_applications(self):
        self.client.force_authenticate(self.user)
        res = self.client.delete(f"/api/applications/{self.a.pk}/")
        self.assertEqual(res.status_code, 403)
        self.assertTrue(PlanningApplication.objects.filter(pk=self.a.pk).exists())

    def test_admin_can_edit_applications(self):
        self.client.force_authenticate(self.admin)
        res = self.client.patch(f"/api/applications/{self.a.pk}/", {"description": "Updated"}, format="json")
        self.assertEqual(res.status_code, 200)

    # --- date validation on partial updates -----------------------------
    def test_patch_received_date_after_existing_decision_is_rejected(self):
        self.a.decision_date = date(2026, 2, 1)
        self.a.save()
        self.client.force_authenticate(self.admin)
        # Only received_date is sent; it must still be checked against the saved decision_date
        res = self.client.patch(f"/api/applications/{self.a.pk}/", {"received_date": "2026-03-01"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["field"], "decision_date")

    # ALERTS new applications inside the users watch area
    def test_alerts_need_login(self):
        res = self.client.get("/api/applications/alerts/")
        self.assertEqual(res.status_code, 403)

    def test_alerts_only_new_applications_in_my_areas(self):
        other = get_user_model().objects.create_user("other", password="pw-12345-test")
        # area covers A and B someone else's area covers C
        AreaOfInterest.objects.create(
            owner=self.user, name="Westport town",
            area=Polygon.from_bbox((-9.53, 53.79, -9.50, 53.81)))
        AreaOfInterest.objects.create(
            owner=other, name="Not mine",
            area=Polygon.from_bbox((-9.53, 53.815, -9.51, 53.83)))
        # A is new, B is old
        self.a.received_date = date(2026, 3, 1)
        self.a.save()
        self.b.received_date = date(2025, 12, 1)
        self.b.save()

        self.client.force_authenticate(self.user)
        res = self.client.get("/api/applications/alerts/?since=2026-01-01")
        self.assertEqual(res.status_code, 200)
        refs = [f["properties"]["reference"] for f in res.data["features"]]
        self.assertEqual(refs, ["A"])  #not B too old not C someone else's area

    def test_alerts_grouped_by_area(self):
        AreaOfInterest.objects.create(owner=self.user, name="Westport town",
                                      area=Polygon.from_bbox((-9.53, 53.79, -9.50, 53.81)))
        AreaOfInterest.objects.create(owner=self.user, name="Up north",
                                      area=Polygon.from_bbox((-9.35, 54.0, -9.25, 54.1)))
        self.a.received_date = date(2026, 3, 1)
        self.a.save()  # A is new and in Westport town, FAR (Jan) is too old for "Up north"

        self.client.force_authenticate(self.user)
        res = self.client.get("/api/areas/alerts/?since=2026-02-01")
        self.assertEqual(res.status_code, 200)
        groups = {g["area"]["properties"]["name"]: g["applications"]["features"] for g in res.data["groups"]}
        self.assertEqual([f["properties"]["reference"] for f in groups["Westport town"]], ["A"])
        self.assertEqual(groups["Up north"], [])  # still listed, so the screen can say "nothing new"

    def test_alerts_bad_date_is_400(self):
        self.client.force_authenticate(self.user)
        res = self.client.get("/api/applications/alerts/?since=yesterday")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["field"], "since")


class PwaTests(APITestCase):
    def test_service_worker_served_from_root(self):
        res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["Content-Type"], "application/javascript")
        self.assertEqual(res["Cache-Control"], "no-cache")
        self.assertIn(b"addEventListener(\"fetch\"", res.content)

    def test_manifest_is_valid_json_with_icons(self):
        import json

        res = self.client.get("/manifest.webmanifest")
        self.assertEqual(res.status_code, 200)
        manifest = json.loads(res.content)
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual({icon["sizes"] for icon in manifest["icons"]}, {"192x192", "512x512"})


class LoadApplicationsTests(APITestCase):
    def test_loads_npad_details_and_ignores_blank_values(self):
        import json
        import tempfile

        from django.core.management import call_command

        geojson = {"type": "FeatureCollection", "features": [
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [-9.52, 53.80]},
             "properties": {"ApplicationNumber": "24/100", "DevelopmentDescription": "new dwelling",
                            "ReceivedDate": 1735689600000, "LinkAppDetails": "https://example.ie/app/24-100",
                            "FloorArea": 180.5, "NumResidentialUnits": 1, "AreaofSite": 0.4}},
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [-9.51, 53.80]},
             "properties": {"ApplicationNumber": "24/101", "DevelopmentDescription": "shed",
                            "ReceivedDate": 1735689600000, "LinkAppDetails": "not a link",
                            "FloorArea": 0, "NumResidentialUnits": None, "AreaofSite": ""}},
        ]}
        with tempfile.NamedTemporaryFile("w", suffix=".geojson", delete=False) as f:
            json.dump(geojson, f)
        call_command("load_applications", f.name, stdout=open("/dev/null", "w"))

        full = PlanningApplication.objects.get(reference="24/100")
        self.assertEqual(full.details_url, "https://example.ie/app/24-100")
        self.assertEqual(full.floor_area_m2, 180.5)
        self.assertEqual(full.residential_units, 1)
        self.assertEqual(full.site_area_ha, 0.4)

        blank = PlanningApplication.objects.get(reference="24/101")
        self.assertEqual(blank.details_url, "")      # not a real link: no broken button
        self.assertIsNone(blank.floor_area_m2)        # 0 means "not recorded"
        self.assertIsNone(blank.residential_units)
        self.assertIsNone(blank.site_area_ha)

    def test_same_number_in_two_councils_are_kept_apart(self):
        import json
        import tempfile

        from django.core.management import call_command

        def feature(council, lng):
            return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lng, 53.80]},
                    "properties": {"PlanningAuthority": f"{council} County Council",
                                   "ApplicationNumber": "24/123", "DevelopmentDescription": "house",
                                   "ReceivedDate": 1735689600000}}

        paths = []
        for council, lng in [("Mayo", -9.52), ("Galway", -9.05)]:
            with tempfile.NamedTemporaryFile("w", suffix=".geojson", delete=False) as f:
                json.dump({"type": "FeatureCollection", "features": [feature(council, lng)]}, f)
            paths.append(f.name)

        make_app("OLD", -9.52, 53.80)  # left over from an old load, --clear should remove it
        call_command("load_applications", *paths, "--clear", stdout=open("/dev/null", "w"))

        refs = sorted(PlanningApplication.objects.values_list("reference", flat=True))
        self.assertEqual(refs, ["GALWAY-24/123", "MAYO-24/123"])

    def test_council_prefix_handles_city_councils(self):
        from planning.management.commands.load_applications import council_prefix

        self.assertEqual(council_prefix("Mayo County Council"), "MAYO-")
        self.assertEqual(council_prefix("Cork City Council"), "CORK CITY-")
        self.assertEqual(council_prefix("Limerick City and County Council"), "LIMERICK-")
        self.assertEqual(council_prefix(None), "")