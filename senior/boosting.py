"""Is a neural network needed? Gradient boosting (many small decision trees) with the same input and the same exact labels as level C.

Trees have no memory, so we give them one: every channel now, and its average over the last 5, 20 and 60 minutes.

    python -m senior.boosting
"""
import pickle
import time

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

from senior import grid
from senior.data import catalog

MEMORY = (5, 20, 60)


def rows(x):
    """(parts, channels, minutes) -> one row for each part and minute."""
    table = x.transpose(0, 2, 1)
    past = [np.stack([pd.DataFrame(p).rolling(m, min_periods=1).mean().to_numpy("float32") for p in table]) for m in MEMORY]
    return np.concatenate([table, *past], 2)


def train(box, names, kind, seed):
    """One forest for servers, one for disks. All broken minutes, and one in ten healthy ones."""
    rng, x, y = np.random.default_rng(seed), [], []
    for n in names:
        truth = box[n]["truth"][:3] if kind == "servers" else box[n]["truth"][3:]
        keep = (truth > 0) | (rng.random(truth.shape) < 0.1)
        x.append(rows(box[n][kind])[keep])
        y.append(truth[keep])
    x, y = np.concatenate(x), np.concatenate(y)
    return HistGradientBoostingClassifier(max_iter=200, learning_rate=0.1, l2_regularization=1.0, class_weight="balanced",
                                          early_stopping=False, max_features=0.3, random_state=seed).fit(x, y)


def run(seed, box, table):
    path = grid.SAVED / f"boosting-{seed}.pkl"
    if path.exists():
        return
    began, result = time.time(), {}
    for part in grid.FOLDS:
        names = list(table.index[table["part"] != part])
        models = {kind: train(box, names, kind, seed) for kind in ("servers", "disks")}
        for n in table.index[table["part"] == part]:
            answer = []
            for kind, model in models.items():
                x = rows(box[n][kind])
                answer.append(model.decision_function(x.reshape(-1, x.shape[2])).reshape(x.shape[:2]))
            result[n] = np.concatenate(answer).astype("float32")
        print(f"boosting, run {seed}: part {part} of 5 done, {time.time() - began:.0f} s", flush=True)
    path.write_bytes(pickle.dumps({"grids": result, "logs": []}))


if __name__ == "__main__":
    open_part = catalog().query("part != 'locked'")
    everything = grid.prepare(open_part)
    for s in (1, 2, 3):
        run(s, everything, open_part)
