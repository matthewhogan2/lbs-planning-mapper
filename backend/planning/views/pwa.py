"""
PWA files served from the site root:

  GET /sw.js                  the service worker (must be at the root to control every page)
  GET /manifest.webmanifest   app name, colours and icons for "Add to Home Screen"
"""
from django.views.generic import TemplateView


class NoCacheTemplateView(TemplateView):
    """A template-rendered file the browser must re-check every time, so updates reach users."""

    def get(self, request, *args, **kwargs):
        response = super().get(request, *args, **kwargs)
        response["Cache-Control"] = "no-cache"
        return response


service_worker = NoCacheTemplateView.as_view(
    template_name="planning/sw.js", content_type="application/javascript"
)
manifest = NoCacheTemplateView.as_view(
    template_name="planning/manifest.webmanifest", content_type="application/manifest+json"
)
