FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY common.py app.py wsgi.py ./
COPY templates/ templates/
COPY static/ static/
COPY models/ models/
COPY data/processed/ data/processed/

ENV APP_ENV=PROD
EXPOSE 8000

CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "2", "--timeout", "60", "wsgi:app"]
