"""Small networks. Layers 4 and 5 for points predict the next value; for heartbeats they redraw the beat."""
import copy

import numpy as np
import pandas as pd
import torch
from torch import nn

from src.layers import center_and_spread

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
PAST = 127               # both networks see the last 127 minutes


class Dense(nn.Module):
    """Layer 4: every past minute is connected to every neuron."""

    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(nn.Linear(PAST, 64), nn.ReLU(), nn.Linear(64, 32), nn.ReLU(), nn.Linear(32, 1))

    def forward(self, x):                       # x: (batch, PAST)
        return self.net(x).squeeze(-1)


class TCN(nn.Module):
    """Layer 5: filters of size 3 with growing gaps, so the view grows quickly."""

    def __init__(self, channels=24, gaps=(1, 2, 4, 8, 16, 32)):
        super().__init__()
        self.first = nn.Conv1d(1, channels, 1)
        self.convs = nn.ModuleList(nn.Conv1d(channels, channels, 3, dilation=gap) for gap in gaps)
        self.gaps = gaps
        self.last = nn.Linear(channels, 1)

    def forward(self, x):
        x = self.first(x.unsqueeze(1))          # (batch, channels, time)
        for conv, gap in zip(self.convs, self.gaps):
            seen = nn.functional.pad(x, (2 * gap, 0))    # pad on the left only: never look ahead
            x = x + torch.relu(conv(seen))      # keep the input and add what is new
        return self.last(x[:, :, -1]).squeeze(-1)        # the last moment has seen all the past


def _windows(values, spread):
    """Return all windows of PAST values, their medians, and the next values."""
    t = torch.tensor(np.asarray(values), dtype=torch.float32, device=DEVICE) / spread
    return t.unfold(0, PAST, 1)[:-1], t[PAST:]


def _prepare(windows):
    """Subtract the median of each window and cut extreme values."""
    middle = windows.median(dim=1).values
    return (windows - middle[:, None]).clamp(-20, 20), middle


def train(model_class, value, learn, seed=0, epochs=15, batch=1024, look=None):
    """Train on windows where every minute is in `learn`. Returns the model and its loss history.

    The last 10% of these windows is not trained on. It tells us which epoch was best.
    `look` is called with the network before the first epoch and after each one.
    """
    torch.manual_seed(seed)
    model = model_class().to(DEVICE)
    model.spread = spread = float(center_and_spread(value[learn])[1])
    windows, target = _windows(value, spread)
    good = np.lib.stride_tricks.sliding_window_view(np.asarray(learn), PAST + 1).all(axis=1)
    good = torch.tensor(np.flatnonzero(good), device=DEVICE)
    cut = int(len(good) * 0.9)
    training, check = good[:cut], good[cut:]

    loss_function = nn.SmoothL1Loss()           # like squared error, but calm about big errors
    optimizer = torch.optim.Adam(model.parameters(), lr=2e-3)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, epochs)
    history, best, best_loss = [], None, float("inf")
    if look:
        look(0, model)
    for epoch in range(epochs):
        model.train()
        total = 0.0
        for rows in training[torch.randperm(len(training), device=DEVICE)].split(batch):
            x, middle = _prepare(windows[rows])
            loss = loss_function(model(x), target[rows] - middle)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            total += loss.item() * len(rows)
        schedule.step()
        model.eval()
        with torch.no_grad():
            parts = [(loss_function(model((p := _prepare(windows[rows]))[0]), target[rows] - p[1]).item(), len(rows))
                     for rows in check.split(8192)]
        check_loss = sum(a * b for a, b in parts) / len(check)
        history.append({"epoch": epoch + 1, "training loss": total / len(training), "check loss": check_loss})
        if check_loss < best_loss:
            best, best_loss = copy.deepcopy(model.state_dict()), check_loss
        if look:
            look(epoch + 1, model)
    model.load_state_dict(best)
    return model, pd.DataFrame(history).set_index("epoch")


@torch.no_grad()
def predict(model, value):
    """Predict every minute from the PAST minutes before it."""
    model.eval()
    windows, _ = _windows(value, model.spread)
    out = []
    for start in range(0, len(windows), 8192):
        x, middle = _prepare(windows[start:start + 8192])
        out.append(model(x) + middle)
    predicted = np.full(len(value), np.nan)
    predicted[PAST:] = torch.cat(out).cpu().numpy() * model.spread
    return pd.Series(predicted, index=value.index)


def forecast_score(value, predicted, fit):
    """Size of the surprise, measured in usual surprises of the fit part."""
    surprise = value - predicted
    center, spread = center_and_spread(surprise[fit].dropna())
    return ((surprise - center) / spread).abs()


# ---------------------------------------------------------------- heartbeats: redraw the beat

BEAT = 288               # numbers in one heartbeat window (0.8 seconds)
NARROW = 8               # the narrow middle: a whole beat must pass through 8 numbers


class DenseAutoencoder(nn.Module):
    """Layer 4: squeeze a beat into 8 numbers and draw it again."""

    def __init__(self):
        super().__init__()
        self.squeeze = nn.Sequential(nn.Linear(BEAT, 64), nn.ReLU(), nn.Linear(64, NARROW))
        self.draw = nn.Sequential(nn.Linear(NARROW, 64), nn.ReLU(), nn.Linear(64, BEAT))

    def forward(self, x):                       # x: (batch, BEAT)
        return self.draw(self.squeeze(x))


class ConvAutoencoder(nn.Module):
    """Layer 5: the same idea, but small filters slide along the beat."""

    def __init__(self):
        super().__init__()
        short = BEAT // 8                       # three steps, each makes the beat half as long
        self.squeeze = nn.Sequential(
            nn.Unflatten(1, (1, BEAT)),
            nn.Conv1d(1, 8, 7, stride=2, padding=3), nn.ReLU(),
            nn.Conv1d(8, 16, 7, stride=2, padding=3), nn.ReLU(),
            nn.Conv1d(16, 16, 7, stride=2, padding=3), nn.ReLU(),
            nn.Flatten(), nn.Linear(16 * short, NARROW))
        self.draw = nn.Sequential(
            nn.Linear(NARROW, 16 * short), nn.ReLU(), nn.Unflatten(1, (16, short)),
            nn.Upsample(scale_factor=2), nn.Conv1d(16, 16, 7, padding=3), nn.ReLU(),
            nn.Upsample(scale_factor=2), nn.Conv1d(16, 8, 7, padding=3), nn.ReLU(),
            nn.Upsample(scale_factor=2), nn.Conv1d(8, 1, 7, padding=3), nn.Flatten())

    def forward(self, x):
        return self.draw(self.squeeze(x))


def train_autoencoder(model_class, shapes, seed=0, epochs=150, batch=32, look=None):
    """Train on normal beats only. The last 15% of them choose the best epoch. `look` as in `train`."""
    torch.manual_seed(seed)
    model = model_class().to(DEVICE)
    model.spread = float(shapes.std())
    x = torch.tensor(shapes, dtype=torch.float32, device=DEVICE) / model.spread
    cut = int(len(x) * 0.85)
    training, check = x[:cut], x[cut:]

    loss_function = nn.MSELoss()                # the average squared mistake
    optimizer = torch.optim.Adam(model.parameters(), lr=2e-3)
    history, best, best_loss = [], None, float("inf")
    if look:
        look(0, model)
    for epoch in range(epochs):
        total = 0.0
        for rows in torch.randperm(cut, device=DEVICE).split(batch):
            loss = loss_function(model(training[rows]), training[rows])
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            total += loss.item() * len(rows)
        with torch.no_grad():
            check_loss = loss_function(model(check), check).item()
        history.append({"epoch": epoch + 1, "training loss": total / cut, "check loss": check_loss})
        if check_loss < best_loss:
            best, best_loss = copy.deepcopy(model.state_dict()), check_loss
        if look:
            look(epoch + 1, model)
    model.load_state_dict(best)
    return model, pd.DataFrame(history).set_index("epoch")


@torch.no_grad()
def rebuild(model, shapes):
    """Let the network draw every beat again."""
    x = torch.tensor(np.asarray(shapes), dtype=torch.float32, device=DEVICE) / model.spread
    return model(x).cpu().numpy() * model.spread


def rebuild_error(model, shapes):
    """The average squared difference between a beat and its redrawn version."""
    return ((np.asarray(shapes) - rebuild(model, shapes)) ** 2).mean(axis=1)
