#!/bin/sh
# Downloads the open datasets into backend/data/.
#   - County boundaries: Tailte Éireann, CC BY 4.0
#   - Planning applications: National Planning Application Database
#     (Dept. of Housing), CC BY 4.0 - all 26 counties, the newest 1,000 per county,
#     already in WGS84 (outSR=4326)
set -e
cd "$(dirname "$0")/../backend/data"

echo "Downloading county boundaries..."
curl -G --fail -o counties.geojson \
  "https://services-eu1.arcgis.com/FH5XCsx8rYXqnjF5/arcgis/rest/services/Counties_NationalStatutoryBoundaries_Ungeneralised_2024/FeatureServer/1/query" \
  --data-urlencode "where=Shape__Area > 1000000" \
  --data-urlencode "outFields=ENG_NAME_VALUE" --data-urlencode "orderByFields=Shape__Area DESC" \
  --data-urlencode "maxAllowableOffset=0.0005" \
  --data-urlencode "geometryPrecision=5" \
  --data-urlencode "outSR=4326" \
  --data-urlencode "f=geojson"

SINCE="${1:-2024-01-01}"
COUNTIES="Carlow Cavan Clare Cork Donegal Dublin Galway Kerry Kildare Kilkenny Laois Leitrim Limerick
Longford Louth Mayo Meath Monaghan Offaly Roscommon Sligo Tipperary Waterford Westmeath Wexford Wicklow"

for COUNTY in $COUNTIES; do
  # Councils are named "<County> County Council", "Cork City Council", "Limerick City and County Council"...
  # "Meath %" on purpose so Meath doesn't also match Westmeath.
  # Dublin has 4 councils, and 2 of them don't have Dublin in the name.
  if [ "$COUNTY" = "Dublin" ]; then
    AUTHORITY="(PlanningAuthority LIKE 'Dublin %' OR PlanningAuthority LIKE 'South Dublin %' OR PlanningAuthority LIKE 'Fingal %' OR PlanningAuthority LIKE '%Rathdown %')"
  else
    AUTHORITY="PlanningAuthority LIKE '$COUNTY %'"
  fi

  FILE="$(echo "$COUNTY" | tr 'A-Z' 'a-z')_applications.geojson"
  printf "%-10s " "$COUNTY"
  curl -sG --fail -o "$FILE" \
    "https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/IrishPlanningApplications/FeatureServer/0/query" \
    --data-urlencode "where=$AUTHORITY AND ReceivedDate >= DATE '$SINCE'" \
    --data-urlencode "outFields=PlanningAuthority,ApplicationNumber,DevelopmentDescription,DevelopmentAddress,ApplicationStatus,Decision,ReceivedDate,DecisionDate,LinkAppDetails,FloorArea,NumResidentialUnits,AreaofSite" \
    --data-urlencode "orderByFields=ReceivedDate DESC" \
    --data-urlencode "resultRecordCount=1000" \
    --data-urlencode "outSR=4326" \
    --data-urlencode "f=geojson"
  echo "$(grep -o '"type":"Feature"' "$FILE" | wc -l | tr -d ' ') applications"
done
ls -lh counties.geojson
