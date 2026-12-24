"""Load the datasets in the simple form the notebooks use."""
import json

import numpy as np
import pandas as pd
import wfdb

from src.download_data import DATA


def load_machine_temperature():
    """Return the temperature readings and the labelled problem windows."""
    table = pd.read_csv(DATA / "nab/machine_temperature_system_failure.csv", parse_dates=["timestamp"])
    # The clock jumps back once, so 12 times appear twice. We keep the first reading.
    table = table.drop_duplicates("timestamp", keep="first")
    series = table.set_index("timestamp")["value"]

    windows = json.loads((DATA / "nab/combined_windows.json").read_text())
    windows = windows["realKnownCause/machine_temperature_system_failure.csv"]
    return series, [(pd.Timestamp(start), pd.Timestamp(end)) for start, end in windows]


def load_kpi(name_start):
    """Return one KPI training series. name_start is the first part of its ID."""
    table = pd.read_csv(DATA / "kpi/phase2_train.csv")
    names = [name for name in table["KPI ID"].unique() if name.startswith(name_start)]
    if len(names) != 1:
        raise ValueError(f"'{name_start}' matches {len(names)} series, expected 1")
    table = table[table["KPI ID"] == names[0]].sort_values("timestamp")
    return table[["timestamp", "value", "label"]].reset_index(drop=True)


def load_ecg(record):
    """Return the first ECG signal (mV), its samples per second, and the labelled beats.

    Beat types: N = normal, V = PVC, A = APC. Other marks, such as "+", are not beats.
    """
    path = str(DATA / "mitbih/mit-bih-arrhythmia-database-1.0.0" / str(record))
    ecg = wfdb.read_record(path, layout="uniform", channels=[0])
    marks = wfdb.read_annotations(path, annotator="atr")
    fs = ecg.metadata.fs
    beats = pd.DataFrame({"sample": marks.sample, "second": marks.sample / fs, "type": marks.symbol})
    beats = beats[beats["type"].isin(["N", "V", "A"])].reset_index(drop=True)
    return ecg.signals.values[:, 0], fs, beats


KPI_SERIES = {"easy": "7103fa0f", "daily": "6d1114ae", "noisy": "42d6616d"}  # chosen in notebook P1


def load_kpi_parts(kind, with_test=False):
    """Return one chosen KPI series, one row per minute, split by time.

    Columns: value, label, real (False when the minute was missing), part (fit, limit, test).
    fit = first 75% of the training file, limit = last 25%, test = the separate test file.
    A missing minute gets the last known value, and we never score it.
    """
    table = load_kpi(KPI_SERIES[kind])
    table["part"] = ["fit" if i < int(len(table) * 0.75) else "limit" for i in range(len(table))]
    if with_test:
        test = pd.read_hdf(DATA / "kpi/phase2_ground_truth.hdf")
        test = test[test["KPI ID"].astype(str).str.startswith(KPI_SERIES[kind])].sort_values("timestamp")
        test = test[["timestamp", "value", "label"]].assign(part="test")
        table = pd.concat([table, test], ignore_index=True)

    table.index = pd.to_datetime(table.pop("timestamp"), unit="s")
    table.index.name = "time"
    if not table.index.is_unique:
        raise ValueError("a minute appears twice")
    full = table.reindex(pd.date_range(table.index[0], table.index[-1], freq="min", name="time"))
    full["real"] = full["value"].notna()
    full["value"] = full["value"].ffill()
    # A missing minute is inside an event only when both sides of it are labelled.
    full["label"] = np.minimum(full["label"].ffill(), full["label"].bfill()).astype(int)
    full["part"] = full["part"].ffill()
    return full
