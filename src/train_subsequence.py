"""Pattern anomalies (heartbeats) from start to end: train, choose limits, test, save figures and tables.

Run from the project folder:
    python -m src.train_subsequence                train layers 4 and 5; SEA-Net is trained when its file is missing
    python -m src.train_subsequence --load         use the saved networks (much faster)
    python -m src.train_subsequence --skip-seanet  only layers 1 to 5
"""
import argparse
from pathlib import Path

import matplotlib
matplotlib.use("Agg")                     # draw into files, open no window
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import torch
import yaml

from src import beats as B
from src import figures, models, plots
from src import patients as P
from src.evaluate import choose_beat_limit, confusion, count_beats, pr_auc
from src.explain import explain_beat

NETWORKS = {"L4": models.DenseAutoencoder, "L5": models.ConvAutoencoder}
EXAMPLES = {"L1": "hard", "L2": "medium", "L3": "medium", "L4": "easy", "L5": "medium"}   # one explained alert per layer
TITLES = {**{name: f"{name} {B.NAMES[name]}" for name in B.NAMES},
          "top": "SEA-Net (top 10%)", "average": "Same network, all moments"}


def train(config, seeds):
    """Train and save the two autoencoders of each record. They only see normal beats."""
    folder = Path(config["models"])
    folder.mkdir(parents=True, exist_ok=True)
    histories = {}
    for kind in config["records"]:
        _, beats, shapes = B.load_beats(kind)
        normal = shapes[B.is_learn(beats)]
        for name, network_class in NETWORKS.items():
            for seed in seeds:
                network, history = models.train_autoencoder(network_class, normal, seed)
                torch.save({"weights": network.state_dict(), "spread": network.spread}, folder / f"{kind}_{name}_{seed}.pt")
                histories[kind, name, seed] = history
                print(f"trained {kind} {name} seed {seed}: check loss {history['check loss'].min():.4f}", flush=True)
    figures.loss(histories, config["records"], [("L4", "dense"), ("L5", "1D-CNN")], "s3_loss", log=True)


def size_only(beats, shapes):
    """Layer 1 without the time since the last beat. Shows how much the timing is worth."""
    parts = B.layer1_parts(B.make_facts(beats, shapes), B.is_learn(beats))
    score, part = parts[["height", "spread"]].max(axis=1).to_numpy(), (beats["part"] == "limit").to_numpy()
    return score, choose_beat_limit(score[part], beats["abnormal"].to_numpy()[part])


def test(config, seeds):
    """Test every layer alone and all together. Returns one row per record, method and seed."""
    rows, shown, found, cards = [], {}, {}, {}
    for kind in config["records"]:
        signal, beats, shapes = B.load_beats(kind)
        part, abnormal = (beats["part"] == "test").to_numpy(), beats["abnormal"].to_numpy()
        truth = abnormal[part]
        for seed in seeds:
            trained = B.load_layers(kind, beats, shapes, seed, config["models"])
            scores, limits = B.run_alone(beats, shapes, trained)
            found_by = B.run_cascade(beats, scores)[0]
            score, limit = size_only(beats, shapes)
            methods = [("Layer 1 without timing", score, limit)]
            methods += [(TITLES[name], scores[name].to_numpy(), limits[name]) for name in B.NAMES]
            for method, score, limit in methods:
                rows.append({"record": kind, "method": method, "seed": seed, **count_beats(score[part] > limit, truth),
                             "PR-AUC": pr_auc(score[part], truth)})
            rows.append({"record": kind, "method": "Cascade", "seed": seed, **count_beats(found_by[part] > 0, truth)})
            print(f"tested {kind} seed {seed}: cascade caught {rows[-1]['caught']} of {rows[-1]['abnormal']}, "
                  f"{rows[-1]['false alarms']} false alarms", flush=True)
            if seed == seeds[0]:
                shown[kind] = f"{kind.capitalize()}: record {B.ECG_RECORDS[kind]}", beats[part]
                found[kind] = (found_by[part] > 0).to_numpy()
                for name in (n for n, k in EXAMPLES.items() if k == kind):
                    score = scores[name].to_numpy()
                    right = np.flatnonzero((score > limits[name]) & abnormal & part)
                    row = right[np.argsort(score[right])[len(right) // 2]]       # a correct alert with a middle score
                    cards[name] = (f"Layer {name[1]}: {B.NAMES[name]} ({kind})",
                                   explain_beat(name, row, signal, beats, shapes, trained, score))

    figures.beats_result(shown, found, "s4_test_result")
    fig, axes = plt.subplots(1, len(shown), figsize=(13, 3.9))
    for ax, (kind, (_, beats)) in zip(axes, shown.items()):
        r = count_beats(found[kind], beats["abnormal"])
        figures.matrix(ax, [[f"{r['normal'] - r['false alarms']}\ncorrect", f"{r['false alarms']}\nfalse alarms"],
                            [f"{r['abnormal'] - r['caught']}\nmissed", f"{r['caught']}\ncaught"]], kind.capitalize(), "abnormal")
    fig.tight_layout()
    plots.save(fig, "s4_confusion_matrix")
    every_run = pd.DataFrame(rows)
    figures.compare(every_run, "record", "s4_layers_compared", "F1 on the test part")
    figures.reasons([cards[name] for name in sorted(cards)], "s4_five_reasons")
    return every_run


def judge_group(records, group, networks):
    """Score every window of some patients with every method. Returns (all windows, last 40% only)."""
    parts = {}
    for record, (_, signal, beats) in zip(records, group):
        clear = P.window_table(beats, len(signal) / P.RATE).query("clear")
        layer_beats, layer_scores = P.get_layers(record)
        for name in B.NAMES:
            parts.setdefault((name, 0), []).append(
                P.judge_windows(layer_beats, layer_scores[name].to_numpy(), clear).assign(record=record))
        for key, network in networks.items():
            parts.setdefault(key, []).append(P.judge_patient(network, signal, beats)[0].assign(record=record))
        print(f"judged patient {record}", flush=True)
    tables = {key: pd.concat(part, ignore_index=True) for key, part in parts.items()}
    late = tables["L1", 0].set_index(["record", "start"]).index
    return tables, {key: t[t.set_index(["record", "start"]).index.isin(late)] for key, t in tables.items()}


def seanet(config, seeds):
    """Train SEA-Net (or load it), choose the limits on 6 patients, and test on 21 new patients."""
    learn, choose = [P.load_patient(r) for r in P.LEARN], [P.load_patient(r) for r in P.CHOOSE]
    networks, histories = {}, {}
    for version, share in config["versions"].items():
        for seed in seeds:
            networks[version, seed], history = P.get_seanet(version, learn, choose, seed, share, config["models"])
            histories["new patients", version, seed] = history
            print(f"ready: {TITLES[version]} seed {seed}, best check PR-AUC {history['check PR-AUC'].max():.2f}", flush=True)
    figures.loss(histories, ["new patients"], [("top", "SEA-Net"), ("average", "all moments")], "s5_loss_both")

    _, chosen = judge_group(P.CHOOSE, choose, networks)
    limits = {key: choose_beat_limit(t["score"], t["abnormal"]) for key, t in chosen.items()}
    everything, shared = judge_group(P.TEST, [P.load_patient(r) for r in P.TEST], networks)

    rows = []
    complete = {key: t for key, t in everything.items() if key[0] in config["versions"]}
    for part, tables in [("complete records", complete), ("last 40%", shared)]:
        for (name, seed), t in tables.items():
            bad = t[t["abnormal"]]
            rows.append({"windows": part, "method": TITLES[name], "seed": seed,
                         **count_beats(t["score"] > limits[name, seed], t["abnormal"]), "PR-AUC": pr_auc(t["score"], t["abnormal"]),
                         "points right": bad["points_right"].mean(), "by luck": bad["by_luck"].mean()})

    first = everything["top", seeds[0]]
    first = first.assign(marked=first["score"] > limits["top", seeds[0]])
    cells = confusion(first["marked"], first["abnormal"]).to_numpy()
    fig, ax = plt.subplots(figsize=(4.8, 3.8))
    figures.matrix(ax, [[f"{n:,}\n{n / line.sum():.0%}" for n in line] for line in cells],
                   "SEA-Net on 21 new patients (windows)", "abnormal")
    plots.save(fig, "s5_confusion_matrix")
    plt.close(fig)

    people = []
    for record, t in first.groupby("record"):
        bad = t["abnormal"]
        people.append({"record": record, "abnormal windows": bad.sum(), "caught": (t["marked"] & bad).sum(),
                       "normal windows": (~bad).sum(), "false alarms": (t["marked"] & ~bad).sum(),
                       "missed": (~t["marked"] & bad).sum()})
    return pd.DataFrame(rows), pd.DataFrame(people)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--load", action="store_true", help="use the saved networks instead of training")
    parser.add_argument("--skip-seanet", action="store_true", help="only layers 1 to 5")
    arguments = parser.parse_args()
    everything = yaml.safe_load(Path("config.yaml").read_text())
    config, seeds = everything["subsequence"], everything["seeds"]
    plots.set_style()
    Path("results").mkdir(exist_ok=True)
    print("Running on:", models.DEVICE, flush=True)
    if not arguments.load:
        train(config, seeds)
    every_run = test(config, seeds)
    every_run.round(4).to_csv(config["results"], index=False)
    print(every_run.groupby(["record", "method"], sort=False)[["caught", "false alarms", "F1"]].mean().round(2))
    if not arguments.skip_seanet:
        table, people = seanet(everything["seanet"], seeds)
        table.round(4).to_csv(everything["seanet"]["results"], index=False)
        people.to_csv(everything["seanet"]["patients"], index=False)
        print(table.groupby(["windows", "method"], sort=False)[["precision", "recall", "F1", "points right"]].mean().round(2))
    print("Saved the tables in results/ and the figures s3_*, s4_* and s5_* in docs/figures")


if __name__ == "__main__":
    main()
