# Dengue Admissions Forecaster

7-day district-level dengue admissions forecast for Bangladesh, from 21 days
of admissions + weather history. PyTorch LSTM/GRU, tuned with Optuna, tracked
in MLflow, served through a Flask + Tailwind web app (no Streamlit).

Not total-infection estimation. Not clinical decision support. No forecasts
beyond 7 days or outside the dataset's 11 districts.

## 1. Setup

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Download the dataset (Hossen & Hossain, 2019-2026, Zenodo
doi:10.5281/zenodo.24107126, CC BY 4.0) and unzip its CSV(s) into `data/raw/`.

## 2. Pipeline (run in order)

```bash
python inspect_data.py          # confirm column names, then edit common.py's
                                 # DATE_COL / DISTRICT_COL / ADMISSIONS_COL /
                                 # WEATHER_COLS / EXCLUDE_COLS to match
python prepare.py               # builds data/processed/daily.csv
python tune.py --n-trials 5     # smoke test first; time it before committing
                                 # to the full --n-trials 20
mlflow ui                       # inspect trials at http://127.0.0.1:5000
# paste the best trial's params into train_final.py's BEST_CONFIG
python train_final.py           # writes models/model.pt + logs to MLflow
python load_from_mlflow.py --district Dhaka   # viva: reload straight from MLflow
```

## 3. Run the web app locally

```bash
python app.py        # http://127.0.0.1:5000
```

## 4. Deploy

```bash
docker build -t dengue-forecaster .
docker run -p 8000:8000 dengue-forecaster
```

Push to GitHub and connect the repo on Render (uses `render.yaml` +
`Dockerfile`) — free tier, sleeps after ~15 min idle. `wsgi.py` also lets the
same image run on PythonAnywhere's free WSGI app unmodified, as a fallback.

## Repository layout

| Path | Purpose |
|---|---|
| `inspect_data.py` | Reports raw file columns/date ranges (FR-1) |
| `prepare.py` | Builds `data/processed/daily.csv` per district (FR-2) |
| `common.py` | Constants, windowing/split, Dataset, model, training loop, baseline, metrics (FR-3–7) |
| `tune.py` | Optuna search, every trial logged to MLflow (FR-8/9) |
| `train_final.py` | Retrains best config, logs test metrics + model (FR-10/11) |
| `load_from_mlflow.py` | Viva reload-and-predict script |
| `app.py` | Flask routes serving forecasts |
| `templates/index.html`, `static/` | UI per the PRD's design system |
| `Dockerfile`, `render.yaml`, `wsgi.py` | Deployment |

## Licence / data

Dataset: Hossen, M. R., & Hossain, M. M. (2026). *Bangladesh Daily Dengue
Surveillance and Meteorological Dataset (2019–2026)*. Zenodo.
doi:10.5281/zenodo.24107126 (CC BY 4.0). Weather: NASA POWER Daily API.
