from rest_framework import permissions


class IsOwner(permissions.BasePermission):
    """Only the user who created a route or area can see or change it."""

    def has_object_permission(self, request, view, obj):
        return obj.owner == request.user


class IsAdminOrReadOnly(permissions.BasePermission):
    """
    Anyone can read; only staff (admins) can create, edit or delete.
    Planning applications are public records imported from NPAD, so ordinary
    users must not be able to change them.
    """

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_staff)
