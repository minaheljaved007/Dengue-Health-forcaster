"""
wsgi.py — the single entrypoint Render's Gunicorn start command and
PythonAnywhere's WSGI config both point at. No Docker/container involved.
"""
from app import app

if __name__ == "__main__":
    app.run()
