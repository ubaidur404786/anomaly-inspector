"""The five layers for heartbeats. Every beat gets one score from every layer.

The positions of the beats come from the dataset. We judge beats, we do not detect them.
"""
import numpy as np
import pandas as pd
import torch
from sklearn.decomposition import PCA
from sklearn.ensemble import IsolationForest

from src import models
from src.data import load_ecg
from src.evaluate import choose_beat_limit
from src.layers import center_and_spread

ECG_RECORDS = {"easy": 119, "medium": 106, "hard": 209}
BEFORE, AFTER = 162, 126     # we cut out 0.45 s before and 0.35 s after each beat (360 samples = 1 s)
NAMES = {"L1": "Three simple facts", "L2": "Closest normal shape", "L3": "PCA + Isolation Forest",
         "L4": "Dense autoencoder", "L5": "1D-CNN autoencoder"}


def load_beats(kind):
    """Return the signal, the table of beats, and the shape of every beat (one row per beat).

    part: fit = first 40% of the record, limit = next 20%, test = last 40%.
    """
    signal, fs, beats = load_ecg(ECG_RECORDS[kind])
    beats["abnormal"] = beats["type"] != "N"
    beats["interval"] = beats["second"].diff()                     # seconds since the last beat
    share = beats["sample"] / len(signal)
    beats["part"] = np.select([share < 0.4, share < 0.6], ["fit", "limit"], "test")
    whole = (beats["sample"] >= BEFORE) & (beats["sample"] + AFTER <= len(signal)) & beats["interval"].notna()
    beats = beats[whole].reset_index(drop=True)                    # beats at the very edge are cut off
    shapes = np.stack([signal[place - BEFORE:place + AFTER] for place in beats["sample"]])
    return signal, beats, shapes - np.median(shapes, axis=1, keepdims=True)    # remove the slow drift


def is_learn(beats):
    """The beats we learn from: normal beats of the fit part."""
    return ((beats["part"] == "fit") & ~beats["abnormal"]).to_numpy()


def make_facts(beats, shapes):
    """Three simple facts about each beat."""
    return pd.DataFrame({"height": np.ptp(shapes, axis=1),         # highest minus lowest value
                         "spread": shapes.std(axis=1),             # how far the values are from their average
                         "interval": beats["interval"]})


def layer1_parts(facts, learn):
    """How strange is each fact? 1 means: as strange as the strangest normal beat we learned from.

    The interval counts only when it is too SHORT. After an early beat the heart makes a long
    pause, so a long interval belongs to the beat before.
    """
    parts = {}
    for name in facts:
        center, spread = center_and_spread(facts.loc[learn, name])
        score = (facts[name] - center) / spread
        score = -score if name == "interval" else score.abs()
        parts[name] = score / score[learn].max()
    return pd.DataFrame(parts)


def same_scale(shapes):
    """Give every shape the average 0 and the spread 1, so only the form counts."""
    return (shapes - shapes.mean(axis=1, keepdims=True)) / shapes.std(axis=1, keepdims=True)


def layer2(shapes, learn):
    """Distance to the closest normal training beat, and the row of that beat.

    A training beat is never compared with itself.
    """
    a = same_scale(shapes)
    rows = np.flatnonzero(learn)
    b = a[rows]
    squared = (a ** 2).sum(1)[:, None] + (b ** 2).sum(1)[None] - 2 * a @ b.T     # (a - b)^2 = a^2 + b^2 - 2ab
    distance = np.sqrt(np.maximum(squared, 0))
    distance[rows, np.arange(len(rows))] = np.inf
    return distance.min(axis=1), rows[distance.argmin(axis=1)]


def pca_facts(pca, shapes):
    """Two facts: how unusual is the mix of basic shapes, and how much is left over?"""
    amounts = pca.transform(shapes)
    left_over = ((shapes - pca.inverse_transform(amounts)) ** 2).mean(axis=1)
    mix = (amounts ** 2 / pca.explained_variance_).sum(axis=1)
    return np.log(np.column_stack([mix, left_over]))


def fit_layer3(shapes, learn, seed=0):
    """Learn 5 basic shapes, then train an Isolation Forest on the two facts."""
    pca = PCA(n_components=5, random_state=0).fit(shapes[learn])
    forest = IsolationForest(n_estimators=300, random_state=seed).fit(pca_facts(pca, shapes[learn]))
    return pca, forest


def layer3(trained, shapes):
    """Isolation score, 0 to 1. Higher means more unusual."""
    pca, forest = trained
    return -forest.score_samples(pca_facts(pca, shapes))


def score_layer(name, beats, shapes, trained):
    """Return the score of one layer for every beat."""
    learn = is_learn(beats)
    if name == "L1":
        return layer1_parts(make_facts(beats, shapes), learn).max(axis=1).to_numpy()
    if name == "L2":
        return layer2(shapes, learn)[0]
    if name == "L3":
        return layer3(trained["L3"], shapes)
    return models.rebuild_error(trained[name], shapes)


def run_alone(beats, shapes, trained):
    """Every layer judges every beat. Returns scores and limits."""
    part, abnormal = (beats["part"] == "limit").to_numpy(), beats["abnormal"].to_numpy()
    scores = pd.DataFrame({name: score_layer(name, beats, shapes, trained) for name in NAMES})
    return scores, {name: choose_beat_limit(scores.loc[part, name], abnormal[part]) for name in NAMES}


def run_cascade(beats, scores):
    """Each layer judges only the beats that earlier layers did not mark.

    Marked beats stay in the table, so "time since the last beat" is still right for the next one.
    Returns the number of the layer that marked each beat (0 = not marked), the limits, and
    which layers are on guard (see src/cascade.py).
    """
    part, abnormal = (beats["part"] == "limit").to_numpy(), beats["abnormal"].to_numpy()
    seen_normal = (beats["part"] != "test").to_numpy() & ~abnormal
    found_by, limits, on_guard = np.zeros(len(beats), int), {}, {}
    for number, name in enumerate(NAMES, 1):
        score, already = scores[name].to_numpy(), found_by > 0
        limits[name] = choose_beat_limit(score[part], abnormal[part], already[part])
        on_guard[name] = np.isinf(limits[name])
        if on_guard[name]:
            limits[name] = score[seen_normal & ~already].max()
        found_by[(score > limits[name]) & ~already] = number
    return pd.Series(found_by, index=beats.index), limits, on_guard


def load_layers(kind, beats, shapes, seed, folder="models/subsequence"):
    """Load the two networks trained in S3, and train PCA and the forest again (it takes a second)."""
    trained = {"L3": fit_layer3(shapes, is_learn(beats), seed)}
    for name, network_class in [("L4", models.DenseAutoencoder), ("L5", models.ConvAutoencoder)]:
        saved = torch.load(f"{folder}/{kind}_{name}_{seed}.pt", map_location=models.DEVICE)
        network = network_class().to(models.DEVICE)
        network.load_state_dict(saved["weights"])
        network.spread = saved["spread"]
        trained[name] = network
    return trained
