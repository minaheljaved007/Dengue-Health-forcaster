"""
app.py  —  FR-12/13/14

Flask + Jinja2 web app (replaces the originally-proposed Streamlit UI).
Inference only, CPU-only, never retrains. Loads model.pt + scaler +
feature list from models/ and admissions/weather history from
data/processed/daily.csv at startup; serves forecasts from those.

Routes:
    GET  /                  -> the UI shell (control rail + chart + table)
    GET  /api/districts     -> list of districts for the dropdown
    GET  /api/forecast      -> {observed, forecast, rise_flag, telemetry}
"""
import json
import os
import time

import numpy as np
import pandas as pd
import torch
from flask import Flask, jsonify, render_template, request

from common import SeqForecaster, engineer_features, INPUT_WINDOW, OUTPUT_HORIZON

APP_VERSION = "1.0.0"
ENV_BADGE = os.environ.get("APP_ENV", "STAGING").upper()  # set APP_ENV=PROD on the deploy platform
MODELS_DIR = "models"

app = Flask(__name__)

# --------------------------------------------------------------------------
# Load everything ONCE at startup (CPU-only, inference-only — PRD Sec. 5)
# --------------------------------------------------------------------------
_load_status = {"state": "OK", "detail": ""}

try:
    with open(os.path.join(MODELS_DIR, "feature_cols.json")) as f:
        FEATURE_COLS = json.load(f)
    ckpt = torch.load(os.path.join(MODELS_DIR, "model.pt"), map_location="cpu", weights_only=False)
    CONFIG = ckpt["config"]
    MODEL = SeqForecaster(
        ckpt["n_features"], CONFIG["cell_type"], CONFIG["hidden_size"],
        CONFIG["num_layers"], CONFIG["dropout"],
    )
    MODEL.load_state_dict(ckpt["state_dict"])
    MODEL.eval()

    SCALER_MEAN = np.load(os.path.join(MODELS_DIR, "scaler_mean.npy"))
    SCALER_STD = np.load(os.path.join(MODELS_DIR, "scaler_std.npy"))

    DAILY = pd.read_csv(os.path.join("data", "processed", "daily.csv"), parse_dates=["date"])
    DAILY, _ = engineer_features(DAILY)
    DISTRICTS = sorted(DAILY["district"].unique().tolist())
except Exception as e:  # noqa: BLE001 — surface any load failure in the UI's status bar
    _load_status = {"state": "ERR", "detail": str(e)}
    MODEL = None
    DISTRICTS = []


@app.route("/")
def index():
    return render_template(
        "index.html",
        districts=DISTRICTS,
        app_version=APP_VERSION,
        env_badge=ENV_BADGE,
        input_window=INPUT_WINDOW,
        output_horizon=OUTPUT_HORIZON,
        load_status=_load_status,
    )


@app.route("/api/districts")
def api_districts():
    return jsonify({"districts": DISTRICTS})


@app.route("/api/forecast")
def api_forecast():
    t0 = time.perf_counter()

    if MODEL is None:
        return jsonify({"status": "ERR", "detail": f"model not loaded: {_load_status['detail']}"}), 500

    district = request.args.get("district")
    as_of = request.args.get("date")  # the last OBSERVED day; forecast starts the day after

    if district not in DISTRICTS:
        return jsonify({"status": "ERR", "detail": f"unknown district '{district}'"}), 400

    sub = DAILY[DAILY["district"] == district].sort_values("date")
    if as_of:
        sub = sub[sub["date"] <= pd.Timestamp(as_of)]

    if len(sub) < INPUT_WINDOW:
        return jsonify({
            "status": "WARN",
            "detail": f"only {len(sub)} days of history available before this date; "
                      f"need {INPUT_WINDOW}.",
        }), 400

    window = sub.tail(INPUT_WINDOW)
    x = window[FEATURE_COLS].values.astype(np.float32)[None, ...]
    x_scaled = (x - SCALER_MEAN) / SCALER_STD

    with torch.no_grad():
        pred_log = MODEL(torch.from_numpy(x_scaled).float()).numpy()[0]
    forecast_counts = np.maximum(0, np.expm1(pred_log))

    last_date = window["date"].max()
    forecast_dates = [(last_date + pd.Timedelta(days=i)).strftime("%Y-%m-%d")
                       for i in range(1, OUTPUT_HORIZON + 1)]

    # FR-13: flag a forecast rise vs. the last 7 observed days
    last_7_observed = window["admissions"].tail(7).to_numpy()
    rise_flag = bool(forecast_counts.mean() > last_7_observed.mean() * 1.10)  # >10% rise vs. trailing week

    inference_ms = round((time.perf_counter() - t0) * 1000, 1)

    return jsonify({
        "status": "OK",
        "district": district,
        "observed": [
            {"date": d.strftime("%Y-%m-%d"), "admissions": float(a)}
            for d, a in zip(window["date"], window["admissions"])
        ],
        "forecast": [
            {"date": d, "admissions": round(float(c), 1)}
            for d, c in zip(forecast_dates, forecast_counts)
        ],
        "rise_flag": rise_flag,
        "telemetry": {
            "model_version": APP_VERSION,
            "env": ENV_BADGE,
            "inference_ms": inference_ms,
            "input_window": INPUT_WINDOW,
            "output_horizon": OUTPUT_HORIZON,
            "status": _load_status["state"],
        },
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
