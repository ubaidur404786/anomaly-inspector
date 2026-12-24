"""Prepare real data, results and models for the website in app/.

Run from the project folder, after the two training scripts:  python -m src.export_app

The point examples use public NAB data, because the KPI data has no clear licence for a website.
Every case becomes one .json file (texts, limits) and one .bin file (long lists of numbers).
"""
import json
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import yaml
from sklearn.ensemble import IsolationForest

from src import beats as B
from src import cascade, explain, layers, models
from src import patients as P
from src import trust as T
from src.download_data import DATA
from src.evaluate import choose_beat_limit

OUT = Path("app/public/data")
FIXTURES = Path("app/tests/fixtures")      # scores from Python; the app tests compare against them

PUBLIC = {  # file, minutes per row, share for learning, share for learning + limits
    "machine": ("machine_temperature_system_failure", 5, 0.25, 0.50),
    "taxi": ("nyc_taxi", 30, 0.40, 0.55),
    "server": ("ec2_request_latency_system_failure", 5, 0.25, 0.50),
}
AROUND = 2                                 # "same time" = this row and 2 rows on each side
CREATE_RECORD = 100                        # a calm heart that SEA-Net has never seen


class Pack:
    """Collects lists of numbers and writes them into one binary file."""

    def __init__(self):
        self.parts, self.index, self.size = [], {}, 0

    def add(self, name, values, kind):
        data = np.asarray(values).astype(kind)
        self.index[name] = {"type": kind, "at": self.size, "length": int(data.size)}
        raw = data.tobytes()
        raw += b"\0" * (-len(raw) % 4)     # every list starts at a multiple of 4 bytes
        self.parts.append(raw)
        self.size += len(raw)

    def save(self, name, info):
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"{name}.bin").write_bytes(b"".join(self.parts))
        info = {**info, "arrays": self.index}
        (OUT / f"{name}.json").write_text(json.dumps(info, allow_nan=False, separators=(",", ":")), encoding="utf-8")
        print(f"saved {name}: {self.size / 1e6:.2f} MB", flush=True)


def add_forest(pack, forest):
    """Write an Isolation Forest as four lists. A leaf (feature = -1) holds its path length."""
    feature, threshold, left, right, roots, start = [], [], [], [], [], 0
    for tree, columns in zip(forest.estimators_, forest.estimators_features_):
        t = tree.tree_
        depth = np.zeros(t.node_count)
        for node in range(t.node_count):             # parents come before children
            for child in (t.children_left[node], t.children_right[node]):
                if child > 0:
                    depth[child] = depth[node] + 1
        n = t.n_node_samples.astype(float)
        rest = np.where(n <= 1, 0, np.where(n == 2, 1, 2 * (np.log(np.maximum(n - 1, 1)) + np.euler_gamma)
                                            - 2 * (n - 1) / n))
        leaf = t.children_left < 0
        feature.append(np.where(leaf, -1, columns[np.maximum(t.feature, 0)]))
        threshold.append(np.where(leaf, depth + rest, t.threshold))
        left.append(np.where(leaf, 0, t.children_left + start))
        right.append(np.where(leaf, 0, t.children_right + start))
        roots.append(start)
        start += t.node_count
    for name, values, kind in [("feature", feature, "int8"), ("threshold", threshold, "float64"),
                               ("left", left, "int32"), ("right", right, "int32")]:
        pack.add(f"forest_{name}", np.concatenate(values), kind)
    pack.add("forest_roots", roots, "int32")
    n = forest._max_samples
    return float(2 * (np.log(n - 1) + np.euler_gamma) - 2 * (n - 1) / n)     # the usual path length


def save_network(model, example, name, outputs):
    """Write a network as an ONNX file. The browser can run it."""
    model = model.to("cpu").eval()
    (OUT / "models").mkdir(parents=True, exist_ok=True)
    batch = torch.export.Dim("batch", min=1, max=4096)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        torch.onnx.export(model, (example,), str(OUT / "models" / f"{name}.onnx"), input_names=["x"],
                          output_names=outputs, dynamic_shapes=({0: batch},), dynamo=True, external_data=False, verbose=False)


# ---------------------------------------------------------------- point cases (public data)

def load_public(name):
    """One public NAB series with the same columns as in src/data.py."""
    file, minutes, fit, limit = PUBLIC[name]
    table = pd.read_csv(DATA / f"nab/{file}.csv", parse_dates=["timestamp"]).drop_duplicates("timestamp")
    value = table.set_index("timestamp")["value"].resample(f"{minutes}min").mean()      # the same step everywhere
    windows = json.loads((DATA / "nab/combined_windows.json").read_text())[f"realKnownCause/{file}.csv"]
    data = pd.DataFrame({"value": value.ffill(), "real": value.notna(), "label": 0})
    for start, end in windows:
        data.loc[pd.Timestamp(start):pd.Timestamp(end), "label"] = 1
    place = np.arange(len(data)) / len(data)
    data["part"] = np.select([place < fit, place < limit], ["fit", "limit"], "test")
    return data, [(int(data.index.get_indexer([pd.Timestamp(a)], "nearest")[0]),
                   int(data.index.get_indexer([pd.Timestamp(b)], "nearest")[0])) for a, b in windows]


def export_public(name):
    """Train the five layers on one public series and save everything the page needs.

    Limit of each layer: the highest score of any normal moment in the "limit" part. No labelled
    problem is used for it.
    """
    data, windows = load_public(name)
    minutes = PUBLIC[name][1]
    steps = {"day": 1440 // minutes, "around": AROUND}
    value, fit = data["value"], (data["part"] == "fit") & data["real"]
    learn = (data["part"] == "fit") & (data["label"] == 0)
    dense, _ = models.train(models.Dense, value, learn, epochs=40, batch=128)
    tcn, _ = models.train(models.TCN, value, learn, epochs=40, batch=128)
    features = layers.make_features(value, **steps)
    known = features[learn & data["real"]].dropna()
    forest = IsolationForest(n_estimators=100, max_samples=min(256, len(known)), random_state=0).fit(known.to_numpy())

    predicted = {"L2": layers.same_time(value, **steps), "L4": models.predict(dense, value), "L5": models.predict(tcn, value)}
    scores = pd.DataFrame({"L1": layers.layer1(value, fit)})
    usual = {"L1": layers.center_and_spread(value[fit])}
    for layer, line in predicted.items():
        usual[layer] = layers.center_and_spread((value - line)[fit].dropna())
        scores[layer] = ((value - line - usual[layer][0]) / usual[layer][1]).abs()
    good = features.dropna()
    scores["L3"] = pd.Series(-forest.score_samples(good.to_numpy()), index=good.index)
    scores = scores[list(cascade.NAMES)].where(data["real"])

    pack = Pack()
    pack.add("value", value, "float32")
    for layer in cascade.NAMES:
        pack.add(f"score_{layer}", scores[layer], "float32")
        calm = scores[layer][(data["part"] == "limit") & (data["label"] == 0)].dropna()
        pack.add(f"normal_{layer}", np.sort(calm), "float32")
    for layer, line in predicted.items():
        pack.add(f"expected_{layer}", line, "float32")
    path = add_forest(pack, forest)
    pack.save(name, {
        "kind": "point", "start": int(data.index[0].timestamp() * 1000), "minutes": minutes,
        "fitEnd": int((data["part"] == "fit").sum()), "testStart": int((data["part"] != "test").sum()),
        "windows": windows, "forestPath": path, "spread": {"L4": dense.spread, "L5": tcn.spread},
        "limits": {layer: float(scores[layer][(data["part"] == "limit") & (data["label"] == 0)].max()) for layer in cascade.NAMES},
        "usual": {layer: [float(a), float(b)] for layer, (a, b) in usual.items()},
        "factsUsual": [float(v) for v in known.median()],
    })
    example = torch.zeros(3, models.PAST)
    save_network(dense, example, f"{name}_L4", ["y"])
    save_network(tcn, example, f"{name}_L5", ["y"])

    rows = np.linspace(data["part"].ne("test").sum(), len(data) - 1, 60).astype(int)
    rows = [int(r) for r in rows if scores.iloc[r].notna().all()]
    return {"rows": rows, "scores": scores.iloc[rows].round(6).to_numpy().tolist()}


# ---------------------------------------------------------------- heartbeats, layers 1 to 5

def export_heart(kind):
    """The test part of one record, with the scores and the evidence of every layer (seed 0)."""
    signal, beats, shapes = B.load_beats(kind)
    trained = B.load_layers(kind, beats, shapes, 0)
    scores, limits = B.run_alone(beats, shapes, trained)
    learn, test = B.is_learn(beats), (beats["part"] == "test").to_numpy()
    first = int(beats["sample"][test].iloc[0]) - B.BEFORE - 360
    gain = 200
    facts = B.make_facts(beats, shapes)
    parts = B.layer1_parts(facts, learn)
    closest = B.layer2(shapes, learn)[1][test]
    rows, which = np.unique(closest, return_inverse=True)
    shares = np.array([explain.part_reasons(trained["L3"], s).reindex(list(explain.BEAT_PARTS)).to_numpy() for s in shapes[test]])
    marked = np.zeros(test.sum(), bool)
    for name in B.NAMES:
        marked |= scores[name].to_numpy()[test] > limits[name]

    pack = Pack()
    pack.add("signal", np.round(signal[first:] * gain), "int16")
    pack.add("sample", beats["sample"][test] - first, "int32")
    pack.add("abnormal", beats["abnormal"][test], "uint8")
    pack.add("facts", facts[test].to_numpy(), "float32")               # height, spread, interval
    pack.add("factScores", parts[test].to_numpy(), "float32")
    pack.add("closest", which, "int32")
    pack.add("closestShapes", np.round(shapes[rows] * 1000), "int16")
    pack.add("shares", shares, "float32")
    slot = np.full(len(marked), -1)
    slot[marked] = np.arange(marked.sum())
    pack.add("slot", slot, "int32")                                    # which redrawn beat belongs to this beat
    for name in ["L4", "L5"]:
        pack.add(f"redrawn_{name}", np.round(models.rebuild(trained[name], shapes[test][marked]) * 1000), "int16")
    calm = ((beats["part"] == "limit") & ~beats["abnormal"]).to_numpy()
    for name in B.NAMES:
        pack.add(f"score_{name}", scores[name][test], "float32")
        pack.add(f"normal_{name}", np.sort(scores[name][calm]), "float32")
    pack.save(f"heart_{kind}", {
        "kind": "heart", "record": B.ECG_RECORDS[kind], "rate": 360, "gain": gain, "zero": 0,
        "startSecond": first / 360, "limits": {k: float(v) for k, v in limits.items()}, "learned": int(learn.sum()),
        "usual": [float(v) for v in facts[learn].median()]})


# ---------------------------------------------------------------- SEA-Net on new patients

def seanet_limit(model):
    """The limit from the six "choose" patients, as in S5."""
    tables = []
    for record in P.CHOOSE:
        _, signal, beats = P.load_patient(record)
        tables.append(P.judge_patient(model, signal, beats)[0])
    table = pd.concat(tables)
    calm = np.sort(table["score"][~table["abnormal"]])
    return choose_beat_limit(table["score"], table["abnormal"]), calm


def export_patient(name, record, model, limit, calm):
    """One complete record of a person SEA-Net has never seen."""
    raw, signal, beats = P.load_patient(record)
    table, moments = P.judge_patient(model, signal, beats)
    clear = P.window_table(beats, len(signal) / P.RATE)["clear"].to_numpy()
    moments = moments[clear]
    pack = Pack()
    pack.add("signal", np.round(signal * 400), "int16")
    pack.add("second", beats["second"], "float32")
    pack.add("abnormal", beats["abnormal"], "uint8")
    pack.add("windowStart", table["start"], "int32")
    pack.add("windowAbnormal", table["abnormal"], "uint8")
    pack.add("windowScore", table["score"], "float32")
    pack.add("normal", calm, "float32")
    slot = np.full(len(table), -1)
    marked = (table["score"] > limit).to_numpy()
    slot[marked] = np.arange(marked.sum())
    pack.add("slot", slot, "int32")
    pack.add("moments", moments[marked].astype("float32")[:, ::3], "float32")     # every third moment is enough to draw
    pack.add("chosen", np.array([explain.top_moments(m) for m in moments[marked]])[:, ::3], "uint8")
    pack.save(name, {"kind": "patient", "record": record, "rate": P.RATE, "gain": 400, "zero": 0, "limit": float(limit)})


def export_repairs(model, limit):
    """Real alerts for the trust page: what happens when we repair the blamed beat, or another one?"""
    examples = []
    for record, number in [(200, 40), (221, 20), (233, 30)]:
        _, signal, beats = P.load_patient(record)
        table, moments = P.judge_patient(model, signal, beats)
        clear = P.window_table(beats, len(signal) / P.RATE)["clear"].to_numpy()
        moments = moments[clear]
        normal = T.usual_beat(signal, beats)
        good = np.flatnonzero((table["score"] > limit) & table["abnormal"])
        counts = [int(beats["abnormal"][beats["second"].between(s, s + 5, inclusive="left")].sum()) for s in table["start"][good]]
        good = good[np.array(counts) == 1]                         # windows with exactly one abnormal beat
        row = int(good[number % len(good)])
        start = int(table["start"][row])
        inside = np.flatnonzero(beats["second"].between(start + 0.4, start + 4.6))
        seconds = start + np.arange(P.LENGTH) / P.RATE
        owner = P.nearest_beat(beats, seconds[explain.top_moments(moments[row])])
        blamed = int(np.bincount(owner).argmax())
        other = [int(i) for i in inside if abs(i - blamed) > 1]
        if blamed not in inside or not other:
            continue
        versions = {}
        for word, beat in [("before", None), ("blamed", blamed), ("other", other[-1] if other[-1] > blamed else other[0])]:
            edited = signal if beat is None else repair(signal, beats, beat, normal)
            score, m = P.judge(model, edited, [start])
            versions[word] = {"signal": np.round(edited[start * P.RATE:][:P.LENGTH], 4).tolist(), "score": float(score[0]),
                              "chosen": np.flatnonzero(explain.top_moments(m[0])).tolist(),
                              "beat": None if beat is None else float(beats["second"][beat] - start)}
        examples.append({"record": record, "second": start, "limit": float(limit), **versions})
        print(f"repair example {record}: " + ", ".join(f"{k} {v['score']:.2f}" for k, v in versions.items()), flush=True)
    (OUT / "repairs.json").write_text(json.dumps(examples, separators=(",", ":")))


def repair(signal, beats, beat, normal):
    """The signal with one beat replaced by this person's usual beat."""
    first, piece = T.repair_one_beat(signal, beats["sample"].to_numpy() // 2, beat, normal)
    edited = signal.copy()
    edited[first:first + len(piece)] = piece
    return edited


def export_create(model, limit):
    """Everything to score an edited heartbeat in the browser: layers 1 to 5 and SEA-Net."""
    raw, signal, beats = P.load_patient(CREATE_RECORD)
    beats, shapes = P.beats_for_layers(raw, beats)
    learn = B.is_learn(beats)
    trained = {"L3": B.fit_layer3(shapes, learn)}
    for name, network in [("L4", models.DenseAutoencoder), ("L5", models.ConvAutoencoder)]:
        trained[name] = models.train_autoencoder(network, shapes[learn])[0]
    scores = {name: B.score_layer(name, beats, shapes, trained) for name in B.NAMES}
    scale = {name: float(np.quantile(score[learn], 0.99)) for name, score in scores.items()}
    limits = {}
    for name in B.NAMES:                                           # one limit for everybody, as in S5
        tables = []
        for record in P.CHOOSE:
            _, other_signal, other = P.load_patient(record)
            clear = P.window_table(other, len(other_signal) / P.RATE).query("clear")
            layer_beats, layer_scores = P.get_layers(record)
            tables.append(P.judge_windows(layer_beats, layer_scores[name].to_numpy(), clear))
        table = pd.concat(tables)
        limits[name] = float(choose_beat_limit(table["score"], table["abnormal"]))

    late = beats[(beats["part"] == "test") & beats["second"].between(1100, 1700)]
    starts = []                                                    # calm windows: every beat is normal, nothing raises an alarm
    for start in range(1100, 1690, 5):
        rows = late.index[late["second"].between(start - 3, start + 8)]
        window = np.arange(start - 1, start + 6)
        calm = not beats["abnormal"][rows].any() and all((scores[n][rows] / scale[n] < limits[n] * 0.9).all() for n in B.NAMES)
        if calm and P.judge(model, signal, [start])[0][0] < limit - 1 and len(window):
            starts.append(start)
    starts = starts[:: max(1, len(starts) // 4)][:4]
    facts = B.make_facts(beats, shapes)
    pca, forest = trained["L3"]
    pack = Pack()
    for i, start in enumerate(starts):                             # 2 seconds before and after the window
        pack.add(f"signal_{i}", raw[(start - 2) * 360:(start + 7) * 360], "float32")
    pack.add("learned", shapes[learn], "float32")
    pack.add("pcaMean", pca.mean_, "float64")
    pack.add("pcaParts", pca.components_, "float64")
    pack.add("pcaVariance", pca.explained_variance_, "float64")
    path = add_forest(pack, forest)
    usual = {}
    for name in facts:
        center, spread = layers.center_and_spread(facts.loc[learn, name])
        raw_score = (facts.loc[learn, name] - center) / spread
        raw_score = -raw_score if name == "interval" else raw_score.abs()
        usual[name] = [float(center), float(spread), float(raw_score.max())]
    pack.save("create", {
        "record": CREATE_RECORD, "limits": limits, "scale": scale, "facts": usual, "forestPath": path,
        "spread": {n: trained[n].spread for n in ["L4", "L5"]}, "seanetLimit": float(limit),
        "windows": [{"start": s, "beats": [round(float(b) * 360) - (s - 2) * 360 for b in beats["second"]
                                           if s - 2.9 < b < s + 6.6]} for s in starts]})
    fixture = []
    for i, start in enumerate(starts):
        rows = [int(r) for r in beats.index[beats["second"].between(start, start + 5, inclusive="left")]]
        fixture.append({"window": i, "beats": [int(beats["sample"][r]) - (start - 2) * 360 for r in rows],
                        "scores": [[float(scores[n][r] / scale[n]) for n in B.NAMES] for r in rows],
                        "seanet": float(P.judge(model, signal, [start])[0][0])})
    save_network(trained["L4"], torch.zeros(3, models.BEAT), "create_L4", ["y"])
    save_network(trained["L5"], torch.zeros(3, models.BEAT), "create_L5", ["y"])
    save_network(model, torch.zeros(3, 1, P.LENGTH), "seanet", ["window", "moments"])
    return fixture


def read_result(name):
    """Read a result table. An editor may have added spaces around the values."""
    table = pd.read_csv(f"results/{name}.csv", skipinitialspace=True).rename(columns=str.strip)
    return table.apply(lambda c: c.str.strip() if not pd.api.types.is_numeric_dtype(c) else c)


def export_results():
    """The result tables, as averages of the training runs."""
    def average(name, keys):
        return read_result(name).groupby(keys, sort=False).mean(numeric_only=True).round(3).reset_index()
    results = {
        "point": average("point_test_results", ["series", "method"]),
        "heart": average("subsequence_test_results", ["record", "method"]),
        "seanet": average("seanet_test_results", ["windows", "method"]),
        "people": read_result("seanet_patients"), "trust": read_result("trust_summary")}
    (OUT / "results.json").write_text(json.dumps({k: json.loads(t.to_json(orient="records")) for k, t in results.items()}))


def main():
    config = yaml.safe_load(Path("config.yaml").read_text())
    FIXTURES.mkdir(parents=True, exist_ok=True)
    fixtures = {name: export_public(name) for name in PUBLIC}
    for kind in B.ECG_RECORDS:
        export_heart(kind)
    learn, choose = [], []                                         # only needed when the network must be trained
    if not Path(config["seanet"]["models"], "top_0.pt").exists():
        learn, choose = [P.load_patient(r) for r in P.LEARN], [P.load_patient(r) for r in P.CHOOSE]
    model, _ = P.get_seanet("top", learn, choose, 0, 0.1, config["seanet"]["models"])
    limit, calm = seanet_limit(model)
    export_patient("patient_good", 200, model, limit, calm)
    export_patient("patient_bad", 117, model, limit, calm)
    export_repairs(model, limit)
    fixtures["create"] = export_create(model, limit)
    (FIXTURES / "scores.json").write_text(json.dumps(fixtures))

    export_results()
    print("APP DATA READY")


if __name__ == "__main__":
    main()
