"""Everything the page "How it works" needs to show the five checks at work, in use and while they learn.

    python -m src.export_checks_flow          (a few minutes on a graphics card)

In use     two numbers of every beat for the forest, some of its trees, and every beat as the two networks draw it.
           For series of values the app has all of this already.
Learning   the two networks are trained again with the same settings and the same seed, with a picture after every
           round. The first training did not save such pictures. The app keeps the networks of the first training.
"""
import json
from pathlib import Path

import numpy as np

from src import beats as B
from src import layers, models
from src.export_app import PUBLIC, load_public

OUT = Path("app/public/data/flow")
STEP = 3                                                # every third number of a beat is enough to draw
TREES = 12                                              # of the 300 trees, for the details
SHOWN = 96                                              # moments of a series in the picture of the training
BEAT_ROUNDS = [*range(0, 11), *range(12, 31, 2), *range(35, 151, 5)]
NETWORKS = {"point": {"L4": models.Dense, "L5": models.TCN},
            "beat": {"L4": models.DenseAutoencoder, "L5": models.ConvAutoencoder}}


def few(values, digits=3):
    return [round(float(v), digits) for v in np.asarray(values).ravel()]


def curves(history):
    return {"loss": few(history["training loss"], 5), "new": few(history["check loss"], 5), "kept": int(history["check loss"].idxmin())}


def save(name, info, lists=None):
    if lists:
        info["lists"], parts, at = {}, [], 0
        for key, values in lists.items():
            values = np.asarray(values, "<i2").ravel()
            info["lists"][key] = [at, values.size]
            parts.append(values)
            at += values.size
        (OUT / f"checks-{name}.bin").write_bytes(np.concatenate(parts).tobytes())
    (OUT / f"checks-{name}.json").write_text(json.dumps(info, allow_nan=False, separators=(",", ":")), encoding="utf-8")
    for f in OUT.glob(f"checks-{name}.*"):
        print(f, f"{f.stat().st_size / 1e3:.0f} kB", flush=True)


def some_trees(forest):
    """The first trees as lists. A leaf has no feature (-1), and its limit is the number of questions, with an
    estimate for the beats that still share this leaf."""
    trees = []
    for tree in forest.estimators_[:TREES]:
        t = tree.tree_
        depth = np.zeros(t.node_count)
        for node in range(t.node_count):
            for child in (t.children_left[node], t.children_right[node]):
                if child > 0:
                    depth[child] = depth[node] + 1
        n = np.maximum(t.n_node_samples.astype(float), 1)
        rest = np.where(n <= 1, 0, np.where(n == 2, 1, 2 * (np.log(np.maximum(n - 1, 1)) + np.euler_gamma) - 2 * (n - 1) / n))
        leaf = t.children_left < 0
        trees.append({"feature": np.where(leaf, -1, t.feature).tolist(), "limit": few(np.where(leaf, depth + rest, t.threshold)),
                      "left": np.where(leaf, 0, t.children_left).tolist(), "right": np.where(leaf, 0, t.children_right).tolist()})
    n = forest._max_samples
    return trees, round(float(2 * (np.log(n - 1) + np.euler_gamma) - 2 * (n - 1) / n), 3)


def export_beats(kind):
    _, beats, shapes = B.load_beats(kind)
    learn, part, strange = B.is_learn(beats), beats["part"].to_numpy(), beats["abnormal"].to_numpy()
    trained = B.load_layers(kind, beats, shapes, 0)
    scores, limits = B.run_alone(beats, shapes, trained)
    test, tried = part == "test", part == "limit"
    pca, forest = trained["L3"]
    facts = B.pca_facts(pca, shapes)
    trees, usual = some_trees(forest)

    # One normal and one strange beat of the part that sets the limits: the networks never learn from them.
    middle = {"normal": tried & ~strange, "strange": tried & strange}
    rows = {name: np.flatnonzero(where)[where.sum() // 2] for name, where in middle.items()}
    training = {}
    for name, network in NETWORKS["beat"].items():
        seen = {key: [] for key in rows}

        def look(epoch, model):
            if epoch in BEAT_ROUNDS:
                for key, row in rows.items():
                    seen[key].append(few(models.rebuild(model, shapes[[row]])[0, ::STEP], 2))

        again, history = models.train_autoencoder(network, shapes[learn], look=look)
        first, second = scores[name].to_numpy()[test], models.rebuild_error(again, shapes[test])
        print(f"{kind} {name}: mistakes of the first and the repeated network, correlation {np.corrcoef(first, second)[0, 1]:.4f}")
        training[name] = {**curves(history), "drawn": seen}

    save(kind, {
        "kind": "beat", "step": STEP,
        "count": {"learn": int(learn.sum()), "leftOut": int(((part == "fit") & strange).sum()), "calm": int(middle["normal"].sum()),
                  "strange": int(middle["strange"].sum()), "test": int(test.sum())},
        "limits": {k: float(v) for k, v in limits.items()},
        "tried": {name: {"calm": few(scores[name][middle["normal"]], 6), "strange": few(scores[name][middle["strange"]], 6)} for name in B.NAMES},
        "rounds": BEAT_ROUNDS, "real": {key: few(shapes[row, ::STEP], 2) for key, row in rows.items()}, "training": training,
        "basic": [few(p) for p in pca.components_[:, ::STEP]], "average": few(pca.mean_[::STEP]),
        "known": [few(f, 2) for f in facts[learn]], "facts": [few(f, 3) for f in facts[test]],
        "trees": trees, "usualPath": usual,
    }, {name: np.round(models.rebuild(trained[name], shapes[test])[:, ::STEP] * 1000) for name in NETWORKS["beat"]})


def export_series(name):
    data, _ = load_public(name)
    value, learn = data["value"], (data["part"] == "fit") & (data["label"] == 0)
    good = np.flatnonzero(np.lib.stride_tricks.sliding_window_view(learn.to_numpy(), models.PAST + 1).all(axis=1)) + models.PAST
    # Moments that are not trained on: they only choose the best round. We show the last of them.
    check = good[int(len(good) * 0.9):]
    shown = np.arange(check[-1] - SHOWN + 1, check[-1] + 1)
    training = {}
    for layer, network in NETWORKS["point"].items():
        seen = []
        again, history = models.train(network, value, learn, epochs=40, batch=128,
                                      look=lambda _, model: seen.append(few(models.predict(model, value).iloc[shown], 2)))
        old = json.loads(Path(f"app/public/data/{name}.json").read_text(encoding="utf-8"))["arrays"][f"expected_{layer}"]
        old = np.frombuffer(Path(f"app/public/data/{name}.bin").read_bytes(), old["type"], old["length"], old["at"])
        gap = np.nanmax(np.abs(old - models.predict(again, value).to_numpy())) / again.spread
        print(f"{name} {layer}: largest difference to the first training {gap:.3f} usual spreads")
        training[layer] = {**curves(history), "drawn": {"normal": seen}}
    part = data["part"].to_numpy()
    save(name, {"kind": "point", "rounds": list(range(41)), "first": int(shown[0]), "real": {"normal": few(value.iloc[shown], 2)}, "training": training,
                "count": {"learn": int(len(good) - len(check)), "check": int(len(check)), "leftOut": int(((part == "fit") & ~learn).sum()),
                          "calm": int(((part == "limit") & (data["label"] == 0) & data["real"]).sum()), "test": int((part == "test").sum())}})


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for series in PUBLIC:
        export_series(series)
    for record in B.ECG_RECORDS:
        export_beats(record)
    print("DONE")
