"""Load SHAD: 215 recordings of a storage system with 171 sensors, and split them fairly.

Data: https://github.com/scality/shad (AGPL-3.0). This loader is our own.

First use:  git clone https://github.com/scality/shad data/shad
Then:       python -m senior.data          (reads all files once and writes senior/split.csv)
"""
import re
import xml.etree.ElementTree as ET
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedGroupKFold

ROOT = Path(__file__).resolve().parent.parent
SHAD = ROOT / "data/shad"
READY = ROOT / "data/shad_ready"          # the same data in a form that loads fast
SPLIT = ROOT / "senior/split.csv"

SERVERS = ["store1", "store2", "store3"]
DISKS = ["g1disk01", "g1disk02", "g2disk01", "g2disk02"]          # the disks that hold customer data
SEED = 7
MARCH_DAYS = {"2026-03-11": "1", "2026-03-12": "locked", "2026-03-14": "2", "2026-03-16": "3"}
KIND = {"None": "normal", "Disk": "disk", "Server": "server", "SNode": "program"}


@dataclass
class Recording:
    """One recording. The rows are moments, the columns are the 171 sensors."""
    id: str
    info: pd.Series            # one row of the catalog
    values: pd.DataFrame       # readings; NaN means "no reading"
    labels: pd.DataFrame       # True where a sensor belongs to the broken part, with the clock corrected
    labels_original: pd.DataFrame      # the same, exactly as in the benchmark (about 11 minutes late)


# ---------------------------------------------------------------- what is in the box?

def part_name(part):
    """store2 -> server 2, store2-g1disk01 -> server 2, disk g1disk01."""
    server, _, disk = part.partition("-")
    return f"server {server[-1]}" + (f", disk {disk}" if disk else "")


def sensors_of(part, columns):
    """All sensors of one server or one disk."""
    return [c for c in columns if c.startswith(part + "-")]


def failures(recording, original=False):
    """The true answer as a table: which part was broken, from when to when."""
    labels = recording.labels_original if original else recording.labels
    kind = recording.info["kind"]
    parts = [f"{s}-{d}" for s in SERVERS for d in DISKS] if kind == "disk" else SERVERS
    rows = []
    for part in parts:
        broken = labels[sensors_of(part, labels.columns)].any(axis=1).to_numpy()
        edges = np.flatnonzero(np.diff(np.r_[0, broken.astype(int), 0]))
        for first, after in zip(edges[::2], edges[1::2]):
            start, end = labels.index[first], labels.index[after - 1]
            rows.append({"part": part, "start": start, "end": end,
                         "minutes": round((end - start).total_seconds() / 60) + 1})
    table = pd.DataFrame(rows, columns=["part", "start", "end", "minutes"])
    return table.sort_values(["start", "part"], ignore_index=True)


# ---------------------------------------------------------------- read the original files once

def _read_original(path):
    table = pd.read_csv(path)
    sensors = [c for c in table.columns if c != "metric_timestamp" and not c.startswith("label")]
    time = pd.to_datetime(table["metric_timestamp"], format="mixed", utc=True).dt.tz_localize(None)
    return time.to_numpy("datetime64[ns]"), sensors, table[sensors], table[["label_" + s for s in sensors]]


def _experiment(text):
    """The description without the machine, the start and the remark about telemetry.

    Two recordings with the same result are the same experiment, done twice.
    """
    text = re.sub(r"ran on quarry\d*\s*(starting )?at\s*[\d-]+ [\d:]+,?", "", text)
    return text.replace("(broken telemetry)", "").strip(" .")


def _minutes_late(text, first_reading):
    """Minutes between the launch of the experiment and its first reading. 0 for normal recordings.

    The failure times were counted from the launch, but the labels count them from the first reading.
    So every label starts and ends this much too late. Notebook 01 shows the evidence.
    """
    launch = re.search(r"at\s*(\d{4}-\d\d-\d\d \d\d:\d\d)", text)
    if not launch:
        return 0
    return int((pd.Timestamp(first_reading).floor("min") - pd.Timestamp(launch.group(1))) / pd.Timedelta("1min"))


def _correct_clock(labels, minutes_late):
    """Move all labels earlier. A failure that lasts until the last row still lasts until the last row."""
    if minutes_late == 0:
        return labels.copy()
    row = labels.index.searchsorted(labels.index + pd.Timedelta(minutes=minutes_late), side="left")
    return pd.DataFrame(labels.to_numpy()[np.minimum(row, len(labels) - 1)], labels.index, labels.columns)


def prepare():
    """Read all CSV and XML files, save them in a fast form, and write the split."""
    READY.mkdir(parents=True, exist_ok=True)
    rows, names = [], None
    paths = sorted((SHAD / "Dataset").glob("*/*.csv"), key=lambda p: p.stem)
    if len(paths) != 215:
        raise FileNotFoundError(f"Expected 215 recordings in {SHAD}, found {len(paths)}")
    for number, path in enumerate(paths, 1):
        time, sensors, values, labels = _read_original(path)
        names = names or sensors
        if sensors != names or not (np.diff(time) > np.timedelta64(0, "ns")).all():
            raise ValueError(f"{path.name}: other sensors, or the clock runs backwards")
        note = ET.parse(SHAD / f"Annotations/{path.stem}.xml").getroot()
        text = note.findtext("textual_explanation").strip()
        np.savez(READY / f"{path.stem}.npz", time=time, values=values.to_numpy("float32"),
                 labels=labels.to_numpy(bool))
        rows.append({"id": path.stem, "scenario": path.parent.name, "kind": KIND[note.findtext("type")],
                     "pattern": note.findtext("category"), "severity": note.findtext("criticality"),
                     "start": pd.Timestamp(time[0]).floor("min"), "rows": len(time),
                     "minutes_late": _minutes_late(text, time[0]),
                     "broken_telemetry": "broken telemetry" in text, "text": text})
        if number % 20 == 0 or number == len(paths):
            print(f"read {number} of {len(paths)}", flush=True)
    (READY / "sensors.txt").write_text("\n".join(names))
    table = add_split(pd.DataFrame(rows))
    table.to_csv(SPLIT, index=False)
    return table


# ---------------------------------------------------------------- a fair split

def add_split(table):
    """Give every recording an experiment name and a part: 1 to 5, or locked.

    Recordings of the same experiment always get the same part.
    Normal recordings that were started on the same day belong together.
    """
    table = table.copy()
    normal = table["kind"] == "normal"
    table["experiment"] = np.where(normal, "normal " + table["start"].dt.strftime("%Y-%m-%d"),
                                   table["text"].map(_experiment))
    by_id = table.set_index("id")["experiment"]
    for i, text in zip(table["id"], table["text"]):          # "Rerun of 1773946658 with ..."
        first = re.search(r"Rerun of (?:experiment )?(\d+)", text)
        if first:
            table.loc[table["experiment"] == by_id[i], "experiment"] = by_id[first.group(1)]
    table["experiment"] = pd.factorize(table["experiment"])[0]

    # The 12 normal recordings from March are rare and important: all failures are from March and April.
    # They come from only four days, so we place these days by hand.
    march = normal & (table["start"].dt.month < 6)
    table["part"] = table["start"].dt.strftime("%Y-%m-%d").map(MARCH_DAYS).where(march, "")

    rest = np.flatnonzero(~march)
    group, scenario = table["experiment"].to_numpy(), table["scenario"].to_numpy()
    _, chosen = next(StratifiedGroupKFold(5, shuffle=True, random_state=SEED).split(rest, scenario[rest], group[rest]))
    table.loc[rest[chosen], "part"] = "locked"
    rest = np.delete(rest, chosen)
    folds = StratifiedGroupKFold(5, shuffle=True, random_state=SEED).split(rest, scenario[rest], group[rest])
    for number, (_, chosen) in enumerate(folds, 1):
        table.loc[rest[chosen], "part"] = str(number)
    return table


# ---------------------------------------------------------------- what the notebooks use

def catalog():
    """One row for each recording: what happened, when, and its part of the split."""
    return pd.read_csv(SPLIT, dtype={"id": str, "part": str}, parse_dates=["start"], keep_default_na=False).set_index("id")


_opened = False


@contextmanager
def opened():
    """Inside `with opened():` the locked part can be loaded. Only senior/final.py uses this."""
    global _opened
    _opened = True
    try:
        yield
    finally:
        _opened = False


def load(recording_id, open_locked=False):
    """Load one recording. The locked part stays closed until the final test."""
    info = catalog().loc[str(recording_id)]
    if info["part"] == "locked" and not (open_locked or _opened):
        raise PermissionError(f"{recording_id} is in the locked part. It is opened once, in notebook 10.")
    names = (READY / "sensors.txt").read_text().split("\n")
    with np.load(READY / f"{recording_id}.npz") as saved:
        time = pd.DatetimeIndex(saved["time"], name="time")
        labels = pd.DataFrame(saved["labels"], time, names)
        return Recording(str(recording_id), info, pd.DataFrame(saved["values"], time, names),
                         _correct_clock(labels, info["minutes_late"]), labels)


if __name__ == "__main__":
    done = prepare()
    print(done.groupby(["scenario", "part"]).size().unstack(fill_value=0))
