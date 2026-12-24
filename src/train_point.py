"""Point anomalies from start to end: train, choose limits, test, save figures and the result table.

Run from the project folder:
    python -m src.train_point             train all networks, then test
    python -m src.train_point --load      use the saved networks (much faster)
"""
import argparse
from pathlib import Path

import matplotlib
matplotlib.use("Agg")                     # draw into files, open no window
import matplotlib.pyplot as plt
import pandas as pd
import torch
import yaml

from src import cascade, figures, models, plots
from src.data import load_kpi_parts
from src.evaluate import confusion, count, join_alerts, pr_auc, vus_pr
from src.explain import explain

NETWORKS = {"L4": models.Dense, "L5": models.TCN}


def train(config, seeds):
    """Train and save the networks. They only see normal minutes of the training file."""
    folder = Path(config["models"])
    folder.mkdir(parents=True, exist_ok=True)
    histories = {}
    for kind in config["series"]:
        data = load_kpi_parts(kind)
        learn = (data["part"] == "fit") & (data["label"] == 0)
        for name, network_class in NETWORKS.items():
            for seed in seeds:
                network, history = models.train(network_class, data["value"], learn, seed)
                torch.save({"weights": network.state_dict(), "spread": network.spread}, folder / f"{kind}_{name}_{seed}.pt")
                histories[kind, name, seed] = history
                print(f"trained {kind} {name} seed {seed}: check loss {history['check loss'].min():.4f}", flush=True)
    figures.loss(histories, config["series"], [("L4", "dense network"), ("L5", "TCN")], "p4_loss")


def strongest_alert(name, data, scores, limits):
    """The time of the strongest correct alert of one layer in the test file."""
    right = (scores[name] > limits[name]) & (data["label"] == 1) & (data["part"] == "test")
    return scores[name].where(right).idxmax() if right.any() else None


def test(config, seeds):
    """Test every layer alone and all together. Returns one row per series, method and seed."""
    rows, shown, cards = [], {}, {}
    for kind in config["series"]:
        data = load_kpi_parts(kind, with_test=True)
        part = (data["part"] == "test").to_numpy()
        label = data["label"][part]
        for seed in seeds:
            trained = cascade.load_layers(kind, data, seed, config["models"])
            scores, limits = cascade.run_alone(data, trained)
            found_by = cascade.run_cascade(data, trained)[0]
            for name in cascade.NAMES:
                score = scores[name][part]
                rows.append({"series": kind, "method": f"{name} {cascade.NAMES[name]}",
                             **count(score > limits[name], label), "PR-AUC": pr_auc(score, label), "VUS-PR": vus_pr(score, label)})
            rows.append({"series": kind, "method": "Cascade", **count(found_by[part] > 0, label)})
            print(f"tested {kind} seed {seed}: cascade caught {rows[-1]['caught']} of {rows[-1]['events']}, "
                  f"{rows[-1]['false alarms']} false alarms", flush=True)
            if seed == seeds[0]:
                shown[kind] = data[part], (found_by[part] > 0).to_numpy()
                if kind == "daily":       # one explained alert per layer
                    for name in cascade.NAMES:
                        time = strongest_alert(name, data, scores, limits)
                        if time is not None:
                            cards[f"Layer {name[1]}: {cascade.NAMES[name]} ({kind})"] = explain(
                                name, time, data["value"], data, trained, limits[name], scores[name])

    fig, axes = plt.subplots(len(shown), 1, figsize=(12, 3 * len(shown)))
    for ax, (kind, (data, marked)) in zip(axes, shown.items()):
        plots.show_result(ax, data, marked)
        ax.set_title(f"{kind.capitalize()}: all layers together, test file")
        ax.set_ylabel("Value")
    fig.tight_layout()
    plots.save(fig, "p5_test_result")

    fig, axes = plt.subplots(len(shown), 2, figsize=(9.5, 3 * len(shown)))
    for row, (kind, (data, marked)) in enumerate(shown.items()):
        minutes, events = confusion(marked, data["label"]).to_numpy(), count(marked, data["label"])
        figures.matrix(axes[row, 0], [[f"{n:,}" for n in line] for line in minutes], f"{kind.capitalize()}: minutes")
        figures.matrix(axes[row, 1], [["-", f"{events['false alarms']}\nfalse alarms"],
                                      [f"{events['events'] - events['caught']}\nmissed", f"{events['caught']}\ncaught"]],
                       f"{kind.capitalize()}: events")
    fig.tight_layout()
    plots.save(fig, "p5_confusion_matrix")

    every_run = pd.DataFrame(rows)
    figures.compare(every_run, "series", "p5_layers_compared", "F1 on the test file")
    figures.reasons(list(cards.items()), "p5_strongest_alerts")
    return every_run


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--load", action="store_true", help="use the saved networks instead of training")
    arguments = parser.parse_args()
    everything = yaml.safe_load(Path("config.yaml").read_text())
    config, seeds = everything["point"], everything["seeds"]
    plots.set_style()
    print("Running on:", models.DEVICE, flush=True)
    if not arguments.load:
        train(config, seeds)
    every_run = test(config, seeds)
    Path(config["results"]).parent.mkdir(exist_ok=True)
    every_run.round(4).to_csv(config["results"], index=False)
    print(every_run.groupby(["series", "method"], sort=False)[["caught", "false alarms", "F1"]].mean().round(2))
    print("Saved", config["results"], "and the figures p4_* and p5_* in docs/figures")


if __name__ == "__main__":
    main()
