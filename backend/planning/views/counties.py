"""
/api/counties/  county boundaries (MULTIPOLYGON data)

  GET /api/counties/                        all boundaries as GeoJSON
  GET /api/counties/locate/?lat=&lng=       query 3: which county contains this point
"""
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from ..models import County
from ..serializers import CountyNameSerializer, CountySerializer
from ..spatial import get_point


class CountyViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = County.objects.all()
    serializer_class = CountySerializer

    @action(detail=False)
    def locate(self, request):
        """Query 3, point-in-polygon with ST_Contains on the GiST-indexed boundary."""
        point = get_point(request.query_params)
        county = County.objects.filter(boundary__contains=point).first()
        if county is None:
            raise NotFound("That point isn't inside any loaded county.")
        return Response(CountyNameSerializer(county).data)
