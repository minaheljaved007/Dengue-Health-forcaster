"""
prepare.py  —  FR-2

Reads the raw Zenodo CSV(s), builds ONE continuous daily table per
district (reindexed to a full date range, gaps of <= 3 days linearly
interpolated, longer gaps left as NaN and later dropped as separate
"segments" by common.py's windowing so no window crosses a real gap).

Writes data/processed/daily.csv with columns:
    date, district, admissions, <weather columns...>, is_interpolated

Run AFTER inspect_data.py, and after you've set the column names in
common.py to match what inspect_data.py printed.
"""
import glob
import os

import pandas as pd

from common import DATE_COL, DISTRICT_COL, ADMISSIONS_COL, WEATHER_COLS, EXCLUDE_COLS

RAW_DIR = "data/raw"
OUT_PATH = "data/processed/daily.csv"
MAX_INTERP_GAP_DAYS = 3


def load_raw() -> pd.DataFrame:
    files = sorted(glob.glob(os.path.join(RAW_DIR, "*.csv")))
    if not files:
        raise FileNotFoundError(f"No CSVs in {RAW_DIR}/ — unzip the dataset there first.")
    frames = [pd.read_csv(f) for f in files]
    df = pd.concat(frames, ignore_index=True) if len(frames) > 1 else frames[0]

    # Drop the dataset's own pre-built lag/rolling columns (PRD: build our own history).
    drop_cols = [c for c in df.columns if c in EXCLUDE_COLS]
    if drop_cols:
        print(f"Dropping pre-built lag/rolling columns: {drop_cols}")
        df = df.drop(columns=drop_cols)

    df[DATE_COL] = pd.to_datetime(df[DATE_COL])
    return df


def build_continuous_table(df: pd.DataFrame) -> pd.DataFrame:
    keep_cols = [DATE_COL, DISTRICT_COL, ADMISSIONS_COL] + WEATHER_COLS
    df = df[keep_cols].copy()

    out_frames = []
    for district, g in df.groupby(DISTRICT_COL):
        g = g.sort_values(DATE_COL).drop_duplicates(subset=[DATE_COL])
        full_range = pd.date_range(g[DATE_COL].min(), g[DATE_COL].max(), freq="D")
        g = g.set_index(DATE_COL).reindex(full_range)
        g.index.name = DATE_COL

        was_missing = g[ADMISSIONS_COL].isna()

        # Interpolate only short gaps (<= MAX_INTERP_GAP_DAYS); longer gaps
        # stay NaN so common.py treats them as a segment boundary.
        value_cols = [ADMISSIONS_COL] + WEATHER_COLS
        g[value_cols] = g[value_cols].interpolate(
            method="linear", limit=MAX_INTERP_GAP_DAYS, limit_area="inside"
        )

        g["is_interpolated"] = was_missing & g[ADMISSIONS_COL].notna()
        g[DISTRICT_COL] = district
        g = g.reset_index()
        out_frames.append(g)

    result = pd.concat(out_frames, ignore_index=True)
    result = result.rename(columns={DATE_COL: "date", DISTRICT_COL: "district",
                                     ADMISSIONS_COL: "admissions"})
    return result


def main():
    print("Loading raw data...")
    raw = load_raw()
    print(f"Raw shape: {raw.shape}, districts: {raw[DISTRICT_COL].nunique()}")

    print("Building continuous per-district daily table...")
    daily = build_continuous_table(raw)

    n_rows_before_drop = len(daily)
    still_missing = daily["admissions"].isna().sum()
    print(f"Rows: {n_rows_before_drop}, still-missing admissions after interpolation: {still_missing} "
          f"(these fall inside long gaps and will be excluded from windows, not dropped here)")

    os.makedirs("data/processed", exist_ok=True)
    daily.to_csv(OUT_PATH, index=False)
    print(f"Wrote {OUT_PATH} ({daily.shape[0]} rows, {daily.shape[1]} cols)")


if __name__ == "__main__":
    main()
