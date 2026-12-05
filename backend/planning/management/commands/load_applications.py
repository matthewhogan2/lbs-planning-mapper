"""
Load planning applications (POINT data) from a National Planning
Application Database GeoJSON extract (queried with outSR=4326).

Usage:
    python manage.py load_applications data/*_applications.geojson --clear

--clear wipes the old applications first (watch areas and routes are kept).
"""
import json
from datetime import datetime, timezone

from django.contrib.gis.geos import GEOSGeometry
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from planning.models import PlanningApplication

Status = PlanningApplication.Status
AppType = PlanningApplication.AppType

# Keyword rules for turning free-text descriptions into a category.
# Checked in order; first match wins.
TYPE_KEYWORDS = [
    (AppType.RESIDENTIAL, ["DWELLING", "HOUSE", "APARTMENT", "RESIDENTIAL", "EXTENSION"]),
    (AppType.COMMERCIAL, ["SHOP", "RETAIL", "OFFICE", "HOTEL", "RESTAURANT", "COMMERCIAL", "SIGNAGE"]),
    (AppType.AGRICULTURAL, ["AGRICULTUR", "FARM", "SLATTED", "CATTLE", "SLURRY", "HAY"]),
]


def ms_to_date(value):
    """ArcGIS stores dates as milliseconds since 1970."""
    if value in (None, ""):
        return None
    return datetime.fromtimestamp(value / 1000, tz=timezone.utc).date()


def to_number(value, cast=float):
    """NPAD leaves numbers empty or 0 when not recorded: treat both as unknown."""
    try:
        number = cast(value)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def clean_url(value):
    """Only keep real web links, so the app never shows a broken button."""
    value = (value or "").strip()
    return value[:300] if value.startswith(("http://", "https://")) else ""


def council_prefix(authority):
    """Every council numbers its own applications, so Mayo and Galway can both
    have a 24/123. Prefixing the council keeps references unique:
    "Mayo County Council" -> "MAYO-", "Cork City Council" -> "CORK CITY-"."""
    name = (authority or "").strip().upper()
    for suffix in (" CITY AND COUNTY COUNCIL", " COUNTY COUNCIL", " COUNCIL"):
        if name.endswith(suffix):
            name = name[: -len(suffix)]
            break
    return f"{name}-" if name else ""


def map_status(decision, app_status):
    decision = (decision or "").upper()
    app_status = (app_status or "").upper()
    if "REFUS" in decision:
        return Status.REFUSED
    if "WITHDRAW" in decision or "WITHDRAW" in app_status or "INVALID" in decision:
        return Status.WITHDRAWN
    if "GRANT" in decision or "CONDITIONAL" in decision:
        return Status.GRANTED
    return Status.PENDING


def map_type(description):
    text = (description or "").upper()
    for app_type, words in TYPE_KEYWORDS:
        if any(word in text for word in words):
            return app_type
    return AppType.OTHER


class Command(BaseCommand):
    help = "Load planning applications from a GeoJSON file"

    def add_arguments(self, parser):
        parser.add_argument("paths", nargs="+", help="One or more applications GeoJSON files")
        parser.add_argument("--clear", action="store_true", help="Delete all applications before loading")

    def handle(self, *args, **options):
        files = [self.read(path) for path in options["paths"]]  # read them all first so a bad file loads nothing

        loaded = skipped = 0
        with transaction.atomic():  # all-or-nothing import
            if options["clear"]:
                PlanningApplication.objects.all().delete()

            for data in files:
                for feature in data.get("features", []):
                    props = feature.get("properties") or {}
                    geometry = feature.get("geometry")
                    number = (props.get("ApplicationNumber") or "").strip()
                    received = ms_to_date(props.get("ReceivedDate"))

                    # Skip rows we can't map or identify
                    if not geometry or not number or not received:
                        skipped += 1
                        continue

                    PlanningApplication.objects.update_or_create(
                        reference=council_prefix(props.get("PlanningAuthority")) + number,
                        defaults={
                            "description": (props.get("DevelopmentDescription") or "").strip().capitalize(),
                            "address": (props.get("DevelopmentAddress") or "").strip().title()[:255],
                            "status": map_status(props.get("Decision"), props.get("ApplicationStatus")),
                            "app_type": map_type(props.get("DevelopmentDescription")),
                            "received_date": received,
                            "decision_date": ms_to_date(props.get("DecisionDate")),
                            "details_url": clean_url(props.get("LinkAppDetails")),
                            "floor_area_m2": to_number(props.get("FloorArea")),
                            "residential_units": to_number(props.get("NumResidentialUnits"), int),
                            "site_area_ha": to_number(props.get("AreaofSite")),
                            "location": GEOSGeometry(json.dumps(geometry), srid=4326),
                        },
                    )
                    loaded += 1

        self.stdout.write(self.style.SUCCESS(
            f"Loaded {loaded} applications from {len(files)} file(s) ({skipped} skipped)"
        ))

    def read(self, path):
        try:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, json.JSONDecodeError) as exc:
            raise CommandError(f"Could not read {path}: {exc}")
        if "error" in data:
            raise CommandError(f"{path} is an ArcGIS error, not data: {data['error']}")
        return data
