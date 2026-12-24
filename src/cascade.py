"""Run the five point layers one after the other. Each layer gets what the others left."""
import numpy as np
import pandas as pd
import torch

from src import layers, models
from src.evaluate import choose_limit

NAMES = {"L1": "Robust z-score", "L2": "Same time on earlier days", "L3": "Isolation Forest",
         "L4": "Dense network", "L5": "TCN"}


def train_layers(data, seed=0):
    """Train the layers that need training. Uses the fit part without labelled anomalies."""
    learn = (data["part"] == "fit") & (data["label"] == 0)
    dense, dense_loss = models.train(models.Dense, data["value"], learn, seed)
    tcn, tcn_loss = models.train(models.TCN, data["value"], learn, seed)
    forest = layers.fit_layer3(data["value"], learn & data["real"], seed)
    return {"L3": forest, "L4": dense, "L5": tcn}, {"L4": dense_loss, "L5": tcn_loss}


def score_layer(name, value, data, trained):
    """Return the score of one layer for every minute. Missing minutes get no score."""
    fit = (data["part"] == "fit") & data["real"]
    if name == "L1":
        score = layers.layer1(value, fit)
    elif name == "L2":
        score = layers.layer2(value, fit)
    elif name == "L3":
        score = layers.layer3(trained["L3"], value)
    else:
        score = models.forecast_score(value, models.predict(trained[name], value), fit)
    return score.where(data["real"])


def hide(value, marked):
    """Replace marked minutes by the last unmarked value. The time order stays complete."""
    return value.mask(marked).ffill().bfill()


def run_alone(data, trained):
    """Every layer sees all the data. Returns scores and limits."""
    part = (data["part"] == "limit").to_numpy()
    scores = pd.DataFrame({name: score_layer(name, data["value"], data, trained) for name in NAMES})
    limits = {name: choose_limit(scores.loc[part, name], data["label"][part]) for name in NAMES}
    return scores, limits


def run_cascade(data, trained):
    """Each layer sees the data without the minutes that earlier layers marked.

    Returns the number of the layer that marked each minute (0 = not marked), the limits,
    the score and the input of each layer, and which layers are "on guard".

    A layer is on guard when it cannot improve the result on the limit part. It then keeps
    a strict limit: the highest score of any normal minute in the whole training file.
    """
    part = (data["part"] == "limit").to_numpy()
    found_by = pd.Series(0, index=data.index)
    limits, scores, inputs, on_guard = {}, {}, {}, {}
    for number, name in enumerate(NAMES, 1):
        already = found_by > 0
        inputs[name] = hide(data["value"], already)
        scores[name] = score_layer(name, inputs[name], data, trained).mask(already)
        limits[name] = choose_limit(scores[name][part], data["label"][part], already[part])
        on_guard[name] = np.isinf(limits[name])
        if on_guard[name]:   # nothing left to improve: only react to scores above every normal minute so far
            normal = (data["part"] != "test") & (data["label"] == 0)
            limits[name] = scores[name][normal].max()
        found_by[(scores[name] > limits[name]) & ~already] = number
    return found_by, limits, pd.DataFrame(scores), pd.DataFrame(inputs), on_guard


def load_layers(kind, data, seed, folder="models/point"):
    """Load the two networks trained in P4, and train the forest again (it takes a few seconds)."""
    trained = {}
    for name, network_class in [("L4", models.Dense), ("L5", models.TCN)]:
        saved = torch.load(f"{folder}/{kind}_{name}_{seed}.pt", map_location=models.DEVICE)
        network = network_class().to(models.DEVICE)
        network.load_state_dict(saved["weights"])
        network.spread = saved["spread"]
        trained[name] = network
    learn = (data["part"] == "fit") & data["real"] & (data["label"] == 0)
    trained["L3"] = layers.fit_layer3(data["value"], learn, seed)
    return trained
