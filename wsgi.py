"""
wsgi.py — the single entrypoint Gunicorn (Render/Dockerfile) and
PythonAnywhere's WSGI config both point at, so the same image/app
works unmodified on either host.
"""
from app import app

if __name__ == "__main__":
    app.run()
