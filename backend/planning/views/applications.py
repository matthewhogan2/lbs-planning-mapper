"""
/api/applications/  planning application sites (POINT data)

  GET    /api/applications/?in_bbox=w,s,e,n&status=   list, optionally only the visible map area
  GET    /api/applications/nearest/?lat=&lng=&n=10    query 1: the N closest applications
  GET    /api/applications/within/?lat=&lng=&km=2     query 2: applications within X km
  POST / PATCH / DELETE /api/applications/<id>/       edit (admins only)
  GET    /api/applications/alerts/?since=YYYY-MM-DD    new applications inside my watch areas login
"""

from datetime import date, timedelta

from django.contrib.gis.db.models.functions import Distance
from django.db.models import Exists, OuterRef
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework_gis.filters import InBBoxFilter

from ..models import AreaOfInterest, County, PlanningApplication
from ..permissions import IsAdminOrReadOnly
from ..serializers import PlanningApplicationSerializer
from ..spatial import get_float, get_point, within_metres


class PlanningApplicationViewSet(viewsets.ModelViewSet):
    """CRUD on applications. Reading is public; writing is for admins only."""

    serializer_class = PlanningApplicationSerializer
    permission_classes = [IsAdminOrReadOnly]

    # ?in_bbox=west,south,east,north -> location && envelope, answered by the GiST index.
    # The map sends its current bounds, so only visible points are transferred.
    filter_backends = [InBBoxFilter]
    bbox_filter_field = "location"

    def get_queryset(self):
        qs = PlanningApplication.objects.all()
        status = self.request.query_params.get("status")
        if status:
            valid = PlanningApplication.Status.values
            if status.upper() not in valid:
                raise ValidationError({"status": f"Must be one of {', '.join(valid)}."})
            qs = qs.filter(status=status.upper())

        # county=Mayo only applications inside that county's boundary (ST_Within)
        county_name = self.request.query_params.get("county")
        if county_name:
            county = County.objects.filter(name__iexact=county_name).first()
            if county is None:
                raise ValidationError({"county": f"No county called {county_name}."})
            qs = qs.filter(location__within=county.boundary)
        return qs

    @action(detail=False)
    def nearest(self, request):
        """
        Query 1, GET /api/applications/nearest/?lat=53.8&lng=-9.52&n=10

        The n closest applications to a point, nearest first, each with distance_m.
        Distance() -> ST_DistanceSphere, so ordering is by true metres on the earth.
        """
        point = get_point(request.query_params)
        n = int(get_float(request.query_params, "n", 1, 100, default=10))
        qs = (
            self.get_queryset()
            .annotate(distance=Distance("location", point))
            .order_by("distance")[:n]
        )
        return Response(self.get_serializer(qs, many=True).data)

    @action(detail=False)
    def within(self, request):
        """
        Query 2, GET /api/applications/within/?lat=53.8&lng=-9.52&km=2

        Every application within km kilometres of a point, nearest first.
        Uses ST_DWithin (index pre-filter) then an exact metre check.
        """
        point = get_point(request.query_params)
        km = get_float(request.query_params, "km", 0.1, 50, default=2)
        qs = within_metres(self.get_queryset(), point, km * 1000)
        return Response(self.get_serializer(qs, many=True).data)

    @action(detail=False, permission_classes=[permissions.IsAuthenticated])
    def alerts(self, request):

        """
        GET /api/applications/alerts/?since=2026-11-01
        Shows any new applications inside any of my watch areas. Default is the last 30 days if no date is given.
        Exists + OuterRef checks each point against the areas in one query.
        """

        raw = request.query_params.get("since")
        try:
            since = date.fromisoformat(raw) if raw else date.today() - timedelta(days=30)
        except ValueError:
            raise ValidationError({"since": "Use a date like 2026-11-01."})

        in_my_areas = AreaOfInterest.objects.filter(
            owner=request.user, area__contains=OuterRef("location")
        )
        qs = PlanningApplication.objects.filter(received_date__gte=since).filter(Exists(in_my_areas))
        return Response(self.get_serializer(qs, many=True).data)
