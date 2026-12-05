"""
/api/counties/  county boundaries (MULTIPOLYGON data)

  GET /api/counties/                        all boundaries as GeoJSON, with how many applications are inside each
  GET /api/counties/locate/?lat=&lng=       query 3: which county contains this point
"""
from django.db.models import F, Func, OuterRef, Subquery
from django.db.models.functions import Coalesce
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from django.utils.decorators import method_decorator
from django.views.decorators.cache import cache_page

from ..models import County, PlanningApplication
from ..serializers import CountyNameSerializer, CountySerializer
from ..spatial import get_point


class CountyViewSet(viewsets.ReadOnlyModelViewSet):
  
    serializer_class = CountySerializer

    def get_queryset(self):
        # count the applications inside each county in one query so the dropdown can skip counties with no data
        inside = PlanningApplication.objects.filter(location__within=OuterRef("boundary"))
        count = inside.order_by().annotate(n=Func(F("id"), function="COUNT")).values("n")
        return County.objects.annotate(application_count=Coalesce(Subquery(count), 0))

    #counts only change when the data is reloaded, so keep the answer for an hour
    # instead of re-counting 25k points against 26 outlines (~4s) on every page load
    @method_decorator(cache_page(60 * 60))
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)
    
    @action(detail=False)
    def locate(self, request):
        # query 3, GET /api/counties/locate/?lat=53.8&lng=-9.52
        point = get_point(request.query_params)
        county = County.objects.filter(boundary__contains=point).first()
        if county is None:
            raise NotFound("That point isn't inside any loaded county.")
        return Response(CountyNameSerializer(county).data)