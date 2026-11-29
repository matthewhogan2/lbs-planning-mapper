"""
/api/areas/  a user's watched areas (POLYGON data), login required

  GET / POST            /api/areas/                      list or create your areas
  GET / PATCH / DELETE  /api/areas/<id>/
  GET                   /api/areas/<id>/applications/    query 5: applications inside the area
"""
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from ..models import AreaOfInterest, PlanningApplication
from ..permissions import IsOwner
from ..serializers import AreaOfInterestSerializer, PlanningApplicationSerializer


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
