"""One way of measuring for all methods: the paper's and ours.

When    vus_pr         are the minutes of the failure at the top of the score?
        caught         with one limit from normal recordings: failures found, and normal recordings with a false alarm
Where   ndcg           are the labelled sensors at the top of the list?
        right part     is a broken part at the top of the list of 15 parts?
"""
import json

import numpy as np
import pandas as pd

from senior import grid, paper, peers
from senior.data import SERVERS, failures, load, sensors_of
from src.evaluate import vus_pr

PARTS = SERVERS + peers.DISK_PARTS
BUFFER = 25                 # minutes, as in the paper


# ---------------------------------------------------------------- the measures

def ndcg(score, relevant, places=10):
    """Points for right sensors in the first places, divided by the points of a perfect list.

    Place 1 gives 1 point, place 2 gives 0.63, place 3 gives 0.5: 1 / log2(place + 1).
    """
    relevant = np.asarray(relevant, bool)
    points = 1 / np.log2(np.arange(2, places + 2))
    order = np.argsort(-np.asarray(score, float), kind="stable")[:places]
    return float((relevant[order] * points).sum() / points[:relevant.sum()].sum())


def ndcg_of_guessing(relevant, places=10):
    """The average NDCG of a list in random order."""
    relevant = np.asarray(relevant, bool)
    points = 1 / np.log2(np.arange(2, places + 2))
    return float(relevant.mean() * points.sum() / points[:relevant.sum()].sum())


def parts_from_sensors(score, sensors):
    """Turn 171 sensor scores into 15 part scores: the average over the sensors of each part."""
    score = pd.Series(score, sensors)
    return pd.Series({p: score[sensors_of(p, sensors)].mean() for p in PARTS})


def sensors_from_parts(order, sensors):
    """Our list of sensors: all sensors of the first part, then of the second part, and so on."""
    ranked = [s for part in order for s in sensors_of(part, sensors)]
    ranked = list(dict.fromkeys(ranked + list(sensors)))
    return pd.Series(-np.arange(len(ranked), dtype=float), ranked)[list(sensors)].to_numpy()


# ---------------------------------------------------------------- our rules as one score for each minute

def our_score(values, limits):
    """How far the worst part is beyond our limits, for every minute. 1.0 = exactly at the limit."""
    quiet = peers.silence(values)
    long_enough = pd.concat([quiet[p].rolling(3, min_periods=1).min() for p in quiet], axis=1).max(axis=1)
    writes = np.log(peers.writes_against_twins(values).clip(upper=1)).min(axis=1) / np.log(limits["writes"])
    response = np.log(peers.system_response(values).clip(lower=1)) / np.log(limits["response"])
    return pd.concat([10 * long_enough, writes, response], axis=1).max(axis=1).fillna(0).to_numpy()


def highest(during, top=grid.TOP):
    """The average of the highest minutes of every part, exactly as the network judges."""
    return np.sort(during, axis=1)[:, -top:].mean(1)


def baro(values, start, end):
    """BARO (Pham et al., 2024), a known root-cause method: the largest jump, in units of the usual spread before."""
    x = pd.DataFrame(paper.fill(values), values.index, values.columns)
    before, during = x[x.index < start], x[start:end]
    middle, spread = before.median(), before.quantile(0.75) - before.quantile(0.25)
    return ((during - middle).abs().max() / spread.where(spread > 0, 1)).to_numpy()


# ---------------------------------------------------------------- one table for one method

def _around(event):
    """An alarm belongs to a failure from 3 minutes before it until 20 minutes after it, as in peers.check."""
    return slice(event["start"] - pd.Timedelta("3min"), event["end"] + pd.Timedelta("20min"))


def where_row(event, sensors, part_score, sensor_score, relevant):
    order = part_score.sort_values(ascending=False, kind="stable").index
    broken_servers = {p.split("-")[0] for p in event["parts"]}
    return {"first": order[0], "right part": order[0] in event["parts"],
            "right server": order[0].split("-")[0] in broken_servers,
            "ndcg5": ndcg(sensor_score, relevant, 5), "ndcg10": ndcg(sensor_score, relevant, 10)}


def evaluate(table, method, limits=None, original=False):
    """Two tables for one method: one row per recording (when), one row per failure event (where).

    method: "ours", "baro", "guessing", the name of a saved run of paper.py,
    or a dictionary with one grid (15 parts, minutes) for each recording, from grid.py.
    """
    grids = method if isinstance(method, dict) else None
    saved = paper.read(method) if grids is None and method not in ("ours", "baro", "guessing") else None
    when, where = [], []
    for name, info in table.iterrows():
        recording = load(name)
        values, sensors = recording.values, recording.values.columns
        labels = recording.labels_original if original else recording.labels
        row = {"id": name, "failure": peers.failure_name(info), "pattern": info["pattern"], "part": info["part"]}
        if grids:
            score = grids[name].max(0)                  # the worst part speaks for the system
        elif method == "ours":
            score = our_score(values, limits[info["part"]])
        elif saved:
            score = saved[name]["score"]
        elif method == "guessing":
            score = np.random.default_rng(int(name)).random(len(values))
        else:
            score = None
        happened = peers.events(failures(recording, original))
        if score is not None:
            marked = labels.any(axis=1).to_numpy()
            line, near = pd.Series(score, values.index), pd.Series(False, values.index)
            for e in happened:
                near[_around(e)] = True
            first = happened[0]["start"] - pd.Timedelta("3min") if happened else values.index[0]
            when.append({**row, "highest": line.max(), "vus_pr": vus_pr(score, marked, BUFFER) if marked.any() else np.nan,
                         "peaks": [line[_around(e)].max() for e in happened],
                         "before": line[line.index < first].max(), "outside": line[~near].max()})
        for k, e in enumerate(happened):
            relevant = labels[e["start"]:e["end"]].any().to_numpy()
            row_where = {**row, "event": k, "broken": len(e["parts"]), "sensors": int(relevant.sum())}
            if method == "guessing":
                servers = {p.split("-")[0] for p in e["parts"]}
                where.append({**row_where, "right part": len(e["parts"]) / 15, "right server": len(servers) / 3,
                              "ndcg5": ndcg_of_guessing(relevant, 5), "ndcg10": ndcg_of_guessing(relevant, 10)})
                continue
            if grids:
                during = grids[name][:, slice(*values.index.slice_indexer(e["start"], e["end"]).indices(len(values))[:2])]
                part_score = pd.Series(highest(during), PARTS)
                sensor_score = sensors_from_parts(part_score.sort_values(ascending=False, kind="stable").index, sensors)
            elif method == "ours":
                order = peers.rank_parts(values, e["start"], e["end"], limits[info["part"]])["part"]
                part_score = pd.Series(-np.arange(15.0), order)
                sensor_score = sensors_from_parts(order, sensors)
            else:
                sensor_score = baro(values, e["start"], e["end"]) if method == "baro" else \
                    saved[name]["original" if original else "corrected"][k]
                part_score = parts_from_sensors(sensor_score, sensors)
            where.append({**row_where, **where_row(e, sensors, part_score, sensor_score, relevant)})
    return pd.DataFrame(when), pd.DataFrame(where)


def caught(when, allowed=0.05):
    """Set the limit so that 5% of the normal recordings of the OTHER parts cross it. Then count.

    caught         failure events with an alarm
    false_alarms   normal recordings with an alarm
    before         failure recordings with an alarm BEFORE anything was broken: such a hit is luck
    outside        failure recordings with an alarm anywhere outside the failures
    """
    normal = when["failure"] == "normal"
    limit = {p: when.loc[normal & (when["part"] != p), "highest"].quantile(1 - allowed) for p in when["part"].unique()}
    line, broken = when["part"].map(limit), when[~normal]
    return {"caught": sum(peak > limit[r.part] for r in broken.itertuples() for peak in r.peaks),
            "false_alarms": int((when["highest"] > line)[normal].sum()),
            "before": int((broken["before"] > line[~normal]).sum()),
            "outside": int((broken["outside"] > line[~normal]).sum())}


# ---------------------------------------------------------------- everything at once

def all_runs(table, limits, original=False):
    """Average results of every saved run and of our rules, for each kind of failure and for all events."""
    rows = []
    names = ["guessing", "baro", "ours"] + sorted(p.stem for p in paper.SAVED.glob("*.pkl"))
    for name in names:
        method, _, rest = name.partition("-")
        when, where = evaluate(table, name, limits, original)
        found = caught(when) if len(when) else {}
        for kind in [*sorted(where["failure"].unique()), "all"]:
            a = when[when["failure"] == kind] if kind != "all" and len(when) else when
            b = where if kind == "all" else where[where["failure"] == kind]
            rows.append({"method": method, "input": rest[:-2] or "-", "seed": rest[-1:] or "-",
                         "failure": kind, "events": len(b), "vus_pr": a["vus_pr"].mean() if len(when) else np.nan,
                         **{c: b[c].mean() for c in ["right part", "right server", "ndcg5", "ndcg10"]},
                         **(found if kind == "all" else {})})
        print(name, "done", flush=True)
    return pd.DataFrame(rows)


def summary(when, where):
    """The main numbers of one run."""
    return {"vus_pr": when["vus_pr"].mean(), **{c: where[c].mean() for c in ["right part", "right server", "ndcg5", "ndcg10"]}, **caught(when)}


def kept(name, table, limits, original=False):
    """`evaluate` for a run of grid.py, a run of paper.py or "ours". The two tables are saved, because counting takes a while."""
    path = grid.SAVED / f"tables/{name}{'-original' if original else ''}.json"
    if not path.exists():
        is_grid = (grid.SAVED / f"{name}.pkl").exists()
        tables = evaluate(table, grid.read(name) if is_grid else name, limits, original)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps([t.to_dict("list") for t in tables], default=lambda x: x.item()))
        print(name, "original labels" if original else "", {k: round(float(v), 3) for k, v in summary(*tables).items()}, flush=True)
    return [pd.DataFrame(t) for t in json.loads(path.read_text())]


if __name__ == "__main__":
    import sys
    from senior.data import ROOT, catalog
    open_part = catalog().query("part != 'locked'")
    our_limits, _ = peers.limits_for_each_part(open_part)
    if "grid" in sys.argv:                              # python -m senior.evaluate grid
        runs = sorted(p.stem for p in grid.SAVED.glob("*-[123].pkl"))
        for run in ["ours", *runs]:
            kept(run, open_part, our_limits)
        for run in ["ours", *(r for r in runs if r[:-2] in ("A", "B", "B+", "C"))]:
            kept(run, open_part, our_limits, original=True)
        sys.exit()
    for file, old in [("04_all_runs.csv", False), ("04_all_runs_original_labels.csv", True)]:
        all_runs(open_part, our_limits, old).round(4).to_csv(ROOT / "senior/results" / file, index=False)
