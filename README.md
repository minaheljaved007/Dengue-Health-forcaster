# Dengue Admissions Forecaster

7-day district-level dengue admissions forecast for Bangladesh, from 21 days
of admissions + weather history. PyTorch LSTM/GRU, tuned with Optuna, tracked
in MLflow, served through a Flask + Tailwind web app (no Streamlit).

Not total-infection estimation. Not clinical decision support. Forecasts cover
7 days for the dataset's 65 regions (64 districts plus Dhaka City).

## 1. Setup

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Download *Daily District-Level Dengue Hospitalisations, Deaths and ERA5 Weather
in Bangladesh, 2022–2026* (Saha & Sahajee Prachi, Mendeley Data,
doi:10.17632/xmkrm5mpjt.1, CC BY 4.0) and place
`dengue_weather_district_daily.csv` in `data/raw/`.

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

## 4. Deploy (optional — not needed to run or grade locally)

### Render

`render.yaml` configures a native Python service (`pip install -r requirements.txt`,
then `gunicorn --bind 0.0.0.0:$PORT --workers 2 --timeout 60 wsgi:app`).

### PythonAnywhere (manual WSGI configuration)

PythonAnywhere's current help lists Python 3.13 for the `innit` system image;
check your account's System Image and select the same Python version for the web app
and virtualenv. The local development environment currently uses Python 3.14, so
use Python 3.13 on PythonAnywhere rather than copying the local virtualenv.

1. Upload or clone the project and keep the runtime assets in place:
   `data/processed/daily.csv`, `models/model.pt`, `models/feature_cols.json`,
   `models/scaler_mean.npy`, and `models/scaler_std.npy`. `models/loss_curve.png`
   and `models/metrics.json` power the About panel; forecasts do not require the
   metrics file.
2. In a PythonAnywhere Bash console, create a Python 3.13 virtualenv and install
   only the inference dependencies:

   ```bash
   mkvirtualenv --python=/usr/bin/python3.13 dengue-forecaster
   workon dengue-forecaster
   pip install -r requirements-pythonanywhere.txt
   ```

3. Create a **Manual configuration** web app using Python 3.13. Set its Virtualenv
   field to `/home/<username>/.virtualenvs/dengue-forecaster`.
4. In the WSGI configuration file linked from the Web tab, set the project path
   before importing the WSGI callable:

   ```python
   import sys
   project_home = "/home/<username>/dengue-forecaster"
   if project_home not in sys.path:
       sys.path.insert(0, project_home)
   from wsgi import application
   ```

5. Reload the web app. Flask serves its own `static/` assets; no separate static
   mapping is required. Do not call `app.run()` from the WSGI configuration.

`requirements-pythonanywhere.txt` selects CPU-only PyTorch because this app performs
CPU inference. If the account cannot reach the PyTorch CPU wheel index or does not
have enough disk/memory for PyTorch, installation/runtime compatibility must be
verified on that account before deployment. No deployment or account changes have
been made from this workspace.

## Repository layout

| Path | Purpose |
|---|---|
| `inspect_data.py` | Reports raw file columns/date ranges (FR-1) |
| `prepare.py` | Builds `data/processed/daily.csv` per district (FR-2) |
| `common.py` | Constants, windowing/split, Dataset, model, training loop, baseline, metrics (FR-3–7) |
| `tune.py` | Optuna search, every trial logged to MLflow (FR-8/9) |
| `train_final.py` | Retrains best config, logs test metrics + model (FR-10/11) |
| `write_metrics.py` | Records prior run metrics from the saved checkpoint without retraining |
| `load_from_mlflow.py` | Viva reload-and-predict script |
| `app.py` | Flask API and inference routes |
| `templates/index.html`, `static/` | Dashboard UI and assets |
| `requirements-pythonanywhere.txt` | CPU-only runtime dependencies for PythonAnywhere |
| `render.yaml`, `wsgi.py` | Deployment configuration and WSGI entry point |

## Licence / data

Dataset: Saha, Durjoy, & Sahajee Prachi, Protiti (2026). *Daily District-Level
Dengue Hospitalisations, Deaths and ERA5 Weather in Bangladesh, 2022–2026*.
Mendeley Data, doi:10.17632/xmkrm5mpjt.1 (CC BY 4.0). ERA5 weather is accessed
via Open-Meteo. The project includes 64 districts plus Dhaka City (65 regions).
