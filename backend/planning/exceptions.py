"""
One JSON error format for the whole API, so the front end can always show
a readable message:

    {"error": "Must be between 51.2 and 55.6.", "field": "lat", "status": 400}

`field` is only present for validation errors on a single input.
"""
import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


def _first_message(detail):
    """Dig the first human-readable message (and its field) out of DRF's error data."""
    if isinstance(detail, dict):
        if "detail" in detail:
            return None, str(detail["detail"])
        field, value = next(iter(detail.items()))
        _, message = _first_message(value)
        return (None if field == "non_field_errors" else field), message
    if isinstance(detail, list) and detail:
        return _first_message(detail[0])
    return None, str(detail)


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)

    if response is None:
        # Not an API exception: log it and return JSON instead of an HTML 500 page
        logger.exception("Unhandled error in %s", context.get("view"))
        return Response(
            {"error": "Something went wrong on the server.", "status": 500},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    field, message = _first_message(response.data)
    body = {"error": message, "status": response.status_code}
    if field:
        body["field"] = field
    response.data = body
    return response
