"""
Spatial helpers shared by the API views.

All geometry is stored in EPSG:4326 (WGS84 lng/lat) because that is what Leaflet
uses. Distances are reported in real metres:
  - Distance() on a 4326 field makes GeoDjango emit ST_DistanceSphere (metres).
  - dwithin with a degree value is a cheap, GiST-indexed pre-filter that cuts
    the rows down before the exact metre check runs.
"""
from django.contrib.gis.db.models.functions import Distance, GeomOutputGeoFunc
from django.contrib.gis.geos import Point
from django.contrib.gis.measure import D
from rest_framework.exceptions import ValidationError
from datetime import date, timedelta

# Rough bounding box of the island of Ireland (lng/lat)
IRELAND_BBOX = (-11.0, 51.2, -5.3, 55.6)

# A degree of longitude at Irish latitudes is ~65 km, a degree of latitude ~111 km.
# Dividing by 60 km over-covers slightly, so the index pre-filter never drops a real match.
METRES_PER_DEGREE_SAFE = 60_000


def get_float(params, name, lo, hi, default=None):
    """Read a numeric query parameter and check it is within [lo, hi]."""
    raw = params.get(name, default)
    if raw is None:
        raise ValidationError({name: "This query parameter is required."})
    try:
        value = float(raw)
    except (TypeError, ValueError):
        raise ValidationError({name: "Must be a number."})
    if not lo <= value <= hi:
        raise ValidationError({name: f"Must be between {lo} and {hi}."})
    return value

def get_since(params, default_days=30):
    """Read ?since=YYYY-MM-DD for the alerts. No date given means the last `default_days` days."""
    raw = params.get("since")
    if not raw:
        return date.today() - timedelta(days=default_days)
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ValidationError({"since": "Use a date like 2026-11-01."})
    
def get_point(params):
    """Build a Point from ?lat=&lng=, rejecting anything outside Ireland."""
    min_x, min_y, max_x, max_y = IRELAND_BBOX
    lat = get_float(params, "lat", -90, 90)
    lng = get_float(params, "lng", -180, 180)
    if not (min_y <= lat <= max_y and min_x <= lng <= max_x):
        raise ValidationError({"lat": "That point is outside Ireland. Click somewhere on the island."})
    return Point(lng, lat, srid=4326)


def within_metres(queryset, geom, metres):
    """
    Rows within `metres` of `geom` (a point or a line), nearest first,
    each annotated with `distance` (a Distance object; use .m for metres).
    """
    return (
        queryset
        .filter(location__dwithin=(geom, metres / METRES_PER_DEGREE_SAFE))  # index pre-filter
        .filter(location__distance_lte=(geom, D(m=metres)))                 # exact, in metres
        .annotate(distance=Distance("location", geom))
        .order_by("distance")
    )


class Buffer(GeomOutputGeoFunc):
    """
    ST_Buffer as an ORM expression (GeoDjango doesn't ship one).
    Buffer(geom, radius): radius is in the units of geom's CRS, so transform
    to a metre-based CRS first, e.g. Buffer(Transform("path", 2157), 500).
    """
    function = "ST_Buffer"
