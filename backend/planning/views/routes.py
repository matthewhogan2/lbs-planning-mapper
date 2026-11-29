"""
/api/routes/  a user's proposed routes (LINESTRING data), login required

  GET / POST            /api/routes/                    list or create your routes
  GET / PATCH / DELETE  /api/routes/<id>/
  GET                   /api/routes/<id>/nearby/?m=500  query 4: applications within m metres + the buffer
"""
import json

from django.contrib.gis.db.models.functions import AsGeoJSON, Transform
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import PlanningApplication, Route
from ..permissions import IsOwner
from ..serializers import PlanningApplicationSerializer, RouteSerializer
from ..spatial import Buffer, get_float, within_metres

# Irish Transverse Mercator: a projected CRS in metres, accurate across Ireland.
IRISH_GRID = 2157


class RouteViewSet(viewsets.ModelViewSet):
    serializer_class = RouteSerializer
    permission_classes = [permissions.IsAuthenticated, IsOwner]

    def get_queryset(self):
        return Route.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True)
    def nearby(self, request, pk=None):
        """
        Query 4, applications within m metres of the route, plus the buffer polygon
        so the map can draw the corridor that was searched.

        The buffer is built in Irish Grid metres, then transformed back to WGS84:
        ST_Transform(ST_Buffer(ST_Transform(path, 2157), m), 4326)
        """
        route = self.get_object()
        metres = get_float(request.query_params, "m", 10, 10_000, default=500)
        apps = within_metres(PlanningApplication.objects.all(), route.path, metres)

        buffer_geojson = (
            Route.objects.filter(pk=route.pk)
            .annotate(buf=AsGeoJSON(Transform(Buffer(Transform("path", IRISH_GRID), metres), 4326)))
            .values_list("buf", flat=True)
            .get()
        )
        return Response({
            "buffer": json.loads(buffer_geojson),
            "applications": PlanningApplicationSerializer(apps, many=True).data,
        })
