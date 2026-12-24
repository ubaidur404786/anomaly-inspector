"""Many patients: cut ECG windows, train SEA-Net with one yes/no label per window, and score the result.

Notebook S5 uses this file. A window is 5 seconds long. In training the network only hears
"there is an abnormal beat somewhere in this window" or "there is none".
"""
import copy
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import wfdb
from torch import nn

from src import beats as B
from src.download_data import DATA
from src.evaluate import pr_auc
from src.models import DEVICE, ConvAutoencoder, DenseAutoencoder, train_autoencoder
from src.seanet import SEANet

# The usual split of this dataset, with one correction: 201 and 202 are the same person, so both
# are on the learning side. Records with a pacemaker (102, 104, 107, 217) are left out.
LEARN = [101, 108, 109, 115, 116, 119, 122, 124, 201, 202, 203, 205, 207, 208, 220, 223, 230]
CHOOSE = [106, 112, 114, 118, 209, 215]      # they choose the best epoch and the limits
TEST = [100, 103, 105, 111, 113, 117, 121, 123, 200, 210, 212, 213, 214, 219, 221, 222, 228, 231, 232, 233, 234]

NORMAL_TYPES = list("NLRej")                 # normal, and the usual beat of people with a bundle branch block
ABNORMAL_TYPES = list("VEFAaJS")             # beats from the wrong place in the heart
UNCLEAR = list("Q/f![]")                     # not judged: unknown, paced, or fluttering

RATE = 180                                   # numbers per second after we halve the rate
SECONDS = 5
LENGTH = RATE * SECONDS                      # 900 numbers in one window


def load_patient(record):
    """Return the signal (180 numbers per second) and all beats of one record.

    We always read the same electrode position (MLII), because the shape depends on it.
    """
    path = str(DATA / "mitbih/mit-bih-arrhythmia-database-1.0.0" / str(record))
    ecg = wfdb.read_record(path, layout="uniform", channel_names=["MLII"])
    signal = ecg.signals.values[:, 0]
    marks = wfdb.read_annotations(path, annotator="atr")
    beats = pd.DataFrame({"sample": marks.sample, "second": marks.sample / 360, "type": marks.symbol})
    beats = beats[beats["type"].isin(NORMAL_TYPES + ABNORMAL_TYPES + UNCLEAR)].reset_index(drop=True)
    beats["abnormal"] = beats["type"].isin(ABNORMAL_TYPES)
    beats["unclear"] = beats["type"].isin(UNCLEAR)
    return signal, signal[: len(signal) // 2 * 2].reshape(-1, 2).mean(axis=1), beats


def same_size(windows):
    """Give every window the middle 0 and the spread 1. People have signals of different height."""
    windows = windows - windows.median(dim=-1, keepdim=True).values
    return (windows / windows.std(dim=-1, keepdim=True).clamp(min=1e-3)).clamp(-10, 10)


def window_table(beats, seconds_total):
    """One row per window, without overlap. This is all the network may know: abnormal yes or no."""
    rows = []
    for start in range(0, int(seconds_total) - SECONDS + 1, SECONDS):
        inside = beats[(beats["second"] >= start) & (beats["second"] < start + SECONDS)]
        rows.append({"start": start, "abnormal": bool(inside["abnormal"].any()),
                     "clear": len(inside) > 0 and not inside["unclear"].any()})
    return pd.DataFrame(rows)


def cut(signal, starts):
    """Cut windows from a 180 Hz signal. starts are in seconds. Returns (windows, 1, LENGTH)."""
    signal = torch.as_tensor(signal, dtype=torch.float32, device=DEVICE)
    first = torch.as_tensor(np.round(np.asarray(starts) * RATE).astype(int), device=DEVICE)
    return same_size(signal[first[:, None] + torch.arange(LENGTH, device=DEVICE)])[:, None]


def random_windows(patients, generator, per_patient=360, edge=0.3):
    """New random windows for one round of training, with their yes/no labels.

    A window is skipped when an abnormal beat sits on its edge: then the label would be unfair.
    """
    windows, labels = [], []
    for _, signal, beats in patients:
        starts = generator.uniform(0, len(signal) / RATE - SECONDS - 0.1, per_patient)
        bad = np.sort(beats.loc[beats["abnormal"], "second"].to_numpy())
        unclear = np.sort(beats.loc[beats["unclear"], "second"].to_numpy())

        def between(times, low, high):       # how many of these times are inside each window?
            return np.searchsorted(times, high) - np.searchsorted(times, low)

        inside = between(bad, starts + edge, starts + SECONDS - edge)
        around = between(bad, starts - edge, starts + SECONDS + edge)
        keep = (inside == around) & (between(unclear, starts, starts + SECONDS) == 0)
        windows.append(cut(signal, starts[keep]))
        labels.append(inside[keep] > 0)
    return torch.cat(windows), torch.tensor(np.concatenate(labels), dtype=torch.float32, device=DEVICE)


@torch.no_grad()
def judge(model, signal, starts):
    """Return the score of every window and of every moment (windows, LENGTH)."""
    model.eval()
    parts = [model(x) for x in cut(signal, starts).split(128)]
    return (torch.cat([p[0][:, 0] for p in parts]).cpu().numpy(),
            torch.cat([p[1][:, 0] for p in parts]).cpu().numpy())


def train_seanet(learn, choose, seed=0, top_frac=0.1, epochs=25, batch=64):
    """Train with window labels only. Returns the best network and the history.

    learn, choose   lists from load_patient; the patients in `choose` pick the best epoch
    top_frac        0.1 = the window score is the average of the highest 10% of the moments (0.5 s)
                    1.0 = the average of all moments, for comparison
    """
    torch.manual_seed(seed)
    generator = np.random.default_rng(seed)
    # One output: "how abnormal". The window score is then exactly the average of the top moments.
    model = SEANet(n_classes=1, top_frac=top_frac, max_len=LENGTH).to(DEVICE)
    loss_function = nn.BCEWithLogitsLoss()   # punishes a confident wrong answer most
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-2)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, epochs)

    checks = []
    for _, signal, beats in choose:
        table = window_table(beats, len(signal) / RATE)
        table = table[table["clear"]]
        checks.append((signal, table["start"].to_numpy(), table["abnormal"].to_numpy()))
    truth = np.concatenate([c[2] for c in checks])

    history, best, best_area = [], None, -1.0
    for epoch in range(epochs):
        x, y = random_windows(learn, generator)
        model.train()
        total = 0.0
        for rows in torch.randperm(len(x), device=DEVICE).split(batch):
            loss = loss_function(model(x[rows])[0][:, 0], y[rows])
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total += loss.item() * len(rows)
        schedule.step()
        score = np.concatenate([judge(model, signal, starts)[0] for signal, starts, _ in checks])
        check_loss = loss_function(torch.tensor(score), torch.tensor(truth, dtype=torch.float32)).item()
        area = pr_auc(score, truth)
        history.append({"epoch": epoch + 1, "training loss": total / len(x), "check loss": check_loss,
                        "check PR-AUC": area})
        if area > best_area:
            best, best_area = copy.deepcopy(model.state_dict()), area
    model.load_state_dict(best)
    return model, pd.DataFrame(history).set_index("epoch")


def get_seanet(name, learn, choose, seed, top_frac, folder="models/seanet"):
    """Load a trained network when its file exists. Otherwise train it (about 5 minutes) and save it."""
    path = Path(folder) / f"{name}_{seed}.pt"
    if not path.exists():
        model, history = train_seanet(learn, choose, seed, top_frac)
        path.parent.mkdir(parents=True, exist_ok=True)
        torch.save({"weights": model.state_dict(), "history": history.reset_index().to_dict("list")}, path)
    saved = torch.load(path, map_location=DEVICE)
    model = SEANet(n_classes=1, top_frac=top_frac, max_len=LENGTH).to(DEVICE)
    model.load_state_dict(saved["weights"])
    return model.eval(), pd.DataFrame(saved["history"]).set_index("epoch")


def nearest_beat(beats, seconds):
    """The row of the beat closest to each time."""
    times = beats["second"].to_numpy()
    after = np.clip(np.searchsorted(times, seconds), 1, len(times) - 1)
    return after - (seconds - times[after - 1] < times[after] - seconds)


def judge_patient(model, signal, beats):
    """SEA-Net on one record: one row per window, and whether it points at an abnormal beat.

    points_right   the highest moment belongs to an abnormal beat (belongs = closest beat)
    by_luck        the chance that a random moment of this window does
    points_near    the same, but the beat just before an abnormal beat also counts. An early beat makes a
                   short gap, and the network can put its mark on either side of this gap
    near_by_luck   the chance of that for a random moment
    """
    table = window_table(beats, len(signal) / RATE)
    table["score"], moments = judge(model, signal, table["start"])
    times = table["start"].to_numpy()[:, None] + np.arange(LENGTH) / RATE
    bad = beats["abnormal"].to_numpy()
    closest, top = nearest_beat(beats, times), moments.argmax(axis=1)
    for name, luck, good in [("points_right", "by_luck", bad),
                             ("points_near", "near_by_luck", bad | np.r_[bad[1:], False])]:
        table[name] = good[closest][np.arange(len(table)), top]
        table[luck] = good[closest].mean(axis=1)
    return table[table["clear"]].drop(columns="clear").reset_index(drop=True), moments


# ------------------------------------------------ the five layers on the same patients

def beats_for_layers(raw, beats):
    """Prepare one record for layers 1 to 5: the same columns and shapes as in S0 to S4."""
    beats = beats.copy()
    beats["interval"] = beats["second"].diff()
    share = beats["sample"] / len(raw)
    beats["part"] = np.select([share < 0.4, share < 0.6], ["fit", "limit"], "test")
    whole = (beats["sample"] >= B.BEFORE) & (beats["sample"] + B.AFTER <= len(raw)) & beats["interval"].notna()
    beats = beats[whole & ~beats["unclear"]].reset_index(drop=True)
    shapes = np.stack([raw[place - B.BEFORE:place + B.AFTER] for place in beats["sample"]])
    return beats, shapes - np.median(shapes, axis=1, keepdims=True)


def get_layers(record, folder="models/seanet"):
    """Fit layers 1 to 5 on the normal beats in the first 40% of one record, and score every beat.

    The scores are saved, because the two small networks need about a minute per patient.
    """
    raw, _, beats = load_patient(record)
    beats, shapes = beats_for_layers(raw, beats)
    path = Path(folder) / f"layers_{record}.csv"
    if not path.exists():
        learn = B.is_learn(beats)
        trained = {"L3": B.fit_layer3(shapes, learn)}
        for name, network in [("L4", DenseAutoencoder), ("L5", ConvAutoencoder)]:
            trained[name] = train_autoencoder(network, shapes[learn])[0]
        path.parent.mkdir(parents=True, exist_ok=True)
        pd.DataFrame({name: compare_scale(B.score_layer(name, beats, shapes, trained), learn)
                      for name in B.NAMES}).to_csv(path, index=False)
    return beats, pd.read_csv(path)


def compare_scale(score, learn):
    """Divide by a high score (99%) of this patient's normal beats, so one limit fits all patients."""
    return score / np.quantile(score[learn], 0.99)


def judge_windows(beats, score, table):
    """The five layers score beats. A window gets the score of its highest beat.

    Only windows in the last 40% of the record are kept, because the layers learned from the first 40%.
    """
    seconds, abnormal, out = beats["second"].to_numpy(), beats["abnormal"].to_numpy(), []
    for start, truth in zip(table["start"], table["abnormal"]):
        rows = np.flatnonzero((seconds >= start) & (seconds < start + SECONDS))
        if len(rows) and start >= seconds[beats["part"] == "test"][0]:
            top = rows[np.argmax(score[rows])]
            out.append({"start": start, "abnormal": truth, "score": score[top], "points_right": abnormal[top],
                        "by_luck": abnormal[rows].mean()})
    return pd.DataFrame(out)
