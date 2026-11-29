#!/bin/sh
set -e

# Apply migrations on every start (safe: no-op if already applied)
python manage.py migrate --noinput

# Gather static files for Caddy to serve (fast no-op when unchanged)
python manage.py collectstatic --noinput || echo "collectstatic skipped (read-only dev mount)"

# Run whatever command docker-compose passes (runserver now, gunicorn later)
exec "$@"
