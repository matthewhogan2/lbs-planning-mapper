"""
/api/areas/  a user's watched areas (POLYGON data), login required

  GET / POST            /api/areas/                      list or create your areas
  GET / PATCH / DELETE  /api/areas/<id>/
  GET                   /api/areas/<id>/applications/    query 5: applications inside the area
  GET                   /api/areas/alerts/?since=        new applications grouped by watch area (Alerts screen)
"""
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import AreaOfInterest, PlanningApplication
from ..permissions import IsOwner
from ..serializers import AreaOfInterestSerializer, PlanningApplicationSerializer
from ..spatial import get_since


class AreaOfInterestViewSet(viewsets.ModelViewSet):
    serializer_class = AreaOfInterestSerializer
    permission_classes = [permissions.IsAuthenticated, IsOwner]

    def get_queryset(self):
        return AreaOfInterest.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True)
    def applications(self, request, pk=None):
        """Query 5, point-in-polygon with ST_Within, newest first."""
        area = self.get_object()
        apps = PlanningApplication.objects.filter(location__within=area.area)
        return Response(PlanningApplicationSerializer(apps, many=True).data)

    @action(detail=False)
    def alerts(self, request):
        """
        GET /api/areas/alerts/?since=2026-11-01
        For each of my areas: the area itself plus the applications received since that date
        inside it (ST_Within). Grouped so the Alerts screen can show one card per area.
        """
        since = get_since(request.query_params)
        groups = []
        for area in self.get_queryset():
            new = PlanningApplication.objects.filter(location__within=area.area, received_date__gte=since)
            groups.append({
                "area": AreaOfInterestSerializer(area).data,
                "applications": PlanningApplicationSerializer(new, many=True).data,
            })
        return Response({"since": since, "groups": groups})