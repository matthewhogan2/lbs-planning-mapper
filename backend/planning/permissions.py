from rest_framework import permissions


class IsOwner(permissions.BasePermission):
    """Only the user who created a route or area can see or change it."""

    def has_object_permission(self, request, view, obj):
        return obj.owner == request.user
