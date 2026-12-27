"""The compressor rule and the 200 trees of the general model, step by step, for the page "How it works".

    python -m src.export_trees_flow ../other_project          (less than a minute)

Both were made in another project of ours. This script only reads its models, its clean data and its table of tried
settings. It learns nothing and chooses nothing. The locked test part is not loaded.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

DATA = Path("app/public/data")
OUT = DATA / "flow"
EXAMPLES = ["weather", "traffic", "finance", "iot", "social"]
SAMPLE = 60                                             # signals of each kind in the picture of the training


class Trees:
    """A saved XGBoost model, calculated by hand. Every tree asks questions and ends with a small number."""

    def __init__(self, path):
        learner = json.loads(Path(path).read_text())["learner"]
        self.trees = [{k: np.array(t[k]) for k in ("split_indices", "split_conditions", "left_children", "right_children", "default_left")}
                      for t in learner["gradient_booster"]["model"]["trees"]]
        self.groups = max(1, int(learner["learner_model_param"]["num_class"]))
        self.base = learner["learner_model_param"]["base_score"]

    def start(self):
        """The guess before the first tree."""
        base = np.atleast_1d(np.array(json.loads(self.base) if self.base.startswith("[") else float(self.base), float))
        return base if self.groups > 1 else np.log(base / (1 - base))

    def answers(self, x):
        """The small number of every tree, for every row of x."""
        x = np.asarray(x, "float32")
        out = np.zeros((len(x), len(self.trees)))
        for k, t in enumerate(self.trees):
            node = np.zeros(len(x), int)
            while True:
                inner = t["left_children"][node] >= 0
                if not inner.any():
                    break
                yes = x[np.arange(len(x)), t["split_indices"][node]] < t["split_conditions"][node].astype("float32")
                node = np.where(inner, np.where(yes, t["left_children"][node], t["right_children"][node]), node)
            out[:, k] = t["split_conditions"][node]
        return out

    def way(self, k, row):
        """The questions of tree k for one signal: [number, limit, below it?] each, then the answer."""
        t, node, asked = self.trees[k], 0, []
        row = np.asarray(row, "float32")
        while t["left_children"][node] >= 0:
            f, limit = int(t["split_indices"][node]), float(t["split_conditions"][node])
            yes = bool(row[f] < np.float32(limit))
            asked.append([f, round(limit, 3), int(yes)])
            node = int(t["left_children"][node] if yes else t["right_children"][node])
        return asked


chance = lambda v: 1 / (1 + np.exp(-v))


def few(values, digits=3):
    return [round(float(v), digits) for v in np.asarray(values).ravel()]


def trees(other, limit):
    from features import signal_features               # of the other project
    small = json.loads((other / "models/small.json").read_text())
    yes, kind = Trees(other / "models/anomaly.json"), Trees(other / "models/type.json")
    names, start = small["features"], float(yes.start()[0])
    examples = {}
    for name in EXAMPLES:
        x = np.frombuffer((DATA / f"cases/example-{name}.bin").read_bytes(), "<f4").astype(float)
        row = np.array([[signal_features(x)[k] for k in names]])
        each = yes.answers(row)[0]
        votes = kind.start() + kind.answers(row)[0].reshape(-1, kind.groups).sum(0)
        types = np.exp(votes - votes.max())
        examples[name] = {"signal": few(x), "features": few(row), "each": few(each, 4), "chance": round(float(chance(start + each.sum())), 4),
                          "ways": [yes.way(k, row[0]) for k in range(len(each))], "types": few(types / types.sum(), 4)}
    saved = json.loads((DATA / "cases/layers.json").read_text(encoding="utf-8"))["trees"]
    print("the known example:", saved["chance"], "calculated here:", examples["social"]["chance"])
    assert abs(saved["chance"] - examples["social"]["chance"]) < 0.002

    # How the mistake shrank with every new tree. Every class weighs the same, as in the training.
    with open(other / "data/clean/rats_uni.jsonl", encoding="utf-8") as lines:
        rows = [json.loads(line) for line in lines]
    rows = [r for r in rows if r["source"] in small["domains"] and r["split"] in ("train", "val")]
    x = np.array([list(signal_features(r["values"]).values()) for r in rows])
    bad, learn = np.array([r["label"] == "Anomaly" for r in rows]), np.array([r["split"] == "train" for r in rows])
    sums = start + np.concatenate([np.zeros((len(x), 1)), np.cumsum(yes.answers(x), axis=1)], axis=1)

    def mistake(where):
        p = np.clip(chance(sums[where]), 1e-9, 1 - 1e-9)
        cost = np.where(bad[where][:, None], -np.log(p), -np.log(1 - p))
        return (cost[bad[where]].mean(0) + cost[~bad[where]].mean(0)) / 2

    draw = np.random.default_rng(1)
    some = {name: draw.choice(np.flatnonzero(~learn & where), SAMPLE, False) for name, where in (("strange", bad), ("normal", ~bad))}
    used = np.zeros(len(names), int)                    # how often each number is asked for
    for t in yes.trees:
        np.add.at(used, t["split_indices"][t["left_children"] >= 0], 1)
    result = {"names": names, "types": [t.replace(" Anomaly", "") for t in small["types"]], "start": round(start, 4), "limit": limit, "examples": examples, "used": used.tolist(),
              "learn": {"signals": int(learn.sum()), "new": int((~learn).sum()), "bad": int(bad[learn].sum()), "loss": few(mistake(learn), 4), "newLoss": few(mistake(~learn), 4),
                        "some": {name: [few(chance(sums[r]), 2) for r in place] for name, place in some.items()}}}
    (OUT / "trees.json").write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")


def rule(other, most):
    """Every tried setting of the rule, and February, the healthy month it starts from."""
    table = pd.read_csv(other / "results/warning_tune.csv")
    table = table[table["method"] == "working share only"]
    tries = [{"hours": int(r.lasting_hours), "times": float(r.limit), "limit": round(100 * r.raw_limit, 1), "false": int(r.false), "share": round(100 * r.alarm_share, 1),
              "late": None if pd.isna(r.hours_before) else round(-r.hours_before, 1)} for r in table.itertuples()]
    (OUT / "rule.json").write_text(json.dumps({"tries": tries, "mostShare": round(100 * most)}, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    project = Path(sys.argv[1])
    sys.path.insert(0, str(project / "src"))
    OUT.mkdir(parents=True, exist_ok=True)
    config = yaml.safe_load((project / "config.yaml").read_text(encoding="utf-8"))
    rule(project, config["warning"]["max_alarm_share"])
    trees(project, config["investigate"]["yes_limit"])
    for f in (OUT / "trees.json", OUT / "rule.json"):
        print(f, f"{f.stat().st_size / 1e3:.0f} kB")
