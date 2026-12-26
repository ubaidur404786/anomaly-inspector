"""The methods of the SHAD paper on our split: our own short versions, with the published settings.

kmeans       KMeansAD: groups 40-minute windows of ONE recording. Far from every group = unusual. No training data.
autoencoder  squeezes 171 sensors into 64 numbers and rebuilds them. Learns from normal recordings.
cnn          predicts the next minute from the last 50. Learns from normal recordings.
omni         OmniAnomaly: rebuilds 100 minutes from random hidden states. Learns from normal recordings.

Every method returns one number for each minute and each sensor: how wrong it was there.
Settings: https://github.com/TheDatumOrg/TSB-AD (the source the paper names).

    python -m senior.paper           trains and scores everything, about three hours on a small laptop GPU
"""
import pickle
import sys
import time

import numpy as np
import torch
from numpy.lib.stride_tricks import sliding_window_view
from sklearn.cluster import KMeans
from torch import nn

from senior.data import READY, catalog, failures, load
from senior.peers import events

SAVED = READY / "paper"
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
WINDOW = {"kmeans": 40, "autoencoder": 1, "cnn": 50, "omni": 100}
ROUNDS = {"autoencoder": 50, "cnn": 50, "omni": 20}                    # at most; training stops earlier when it no longer helps
RATE = {"autoencoder": 1e-3, "cnn": 8e-4, "omni": 2e-3}
PARTS = ["1", "2", "3", "4", "5"]


# ---------------------------------------------------------------- the input

def fill(values):
    """Fill every gap with the last known value, as the benchmark's own example does."""
    return values.ffill().bfill().fillna(0).to_numpy("float64")


def prepare(values, scale="own", normal=None, gaps=False):
    """Bring all sensors to the same size: minus the average, divided by the usual spread.

    scale="own" takes both from the recording itself, scale="normal" from the normal recordings.
    gaps=True adds 171 columns that say "this reading is missing".
    """
    x = fill(values)
    middle, spread = (x.mean(0), x.std(0)) if scale == "own" else normal
    x = (x - middle) / np.where(spread > 1e-9 * (1 + np.abs(middle)), spread, 1)
    if gaps:
        x = np.hstack([x, values.isna().to_numpy() * 10.0])        # as strong as a value 10 spreads away
    return np.clip(x, -100, 100).astype("float32")


# ---------------------------------------------------------------- the networks

class Autoencoder(nn.Module):
    def __init__(self, sensors):
        super().__init__()
        def layer(a, b):
            return [nn.Linear(a, b), nn.BatchNorm1d(b), nn.ReLU(), nn.Dropout(0.2)]
        self.net = nn.Sequential(*layer(sensors, 128), *layer(128, 64), *layer(64, 128), nn.Linear(128, sensors))

    def forward(self, x):                               # x: windows of one minute
        return self.net(x[:, -1])


class Filter(nn.Module):
    """A filter over 3 minutes. The same maths as nn.Conv1d, which takes gigabytes on a small GPU here."""
    def __init__(self, a, b):
        super().__init__()
        self.weigh = nn.Linear(3 * a, b)

    def forward(self, x):                               # windows, sensors, minutes
        return self.weigh(x.unfold(2, 3, 1).transpose(1, 2).flatten(2)).transpose(1, 2)


class Forecaster(nn.Module):
    def __init__(self, sensors):
        super().__init__()
        self.read = nn.Sequential(Filter(sensors, 32), nn.ReLU(), nn.MaxPool1d(2),
                                  Filter(32, 40), nn.ReLU(), nn.MaxPool1d(2))
        self.say = nn.Sequential(nn.Linear(80, 40), nn.ReLU(), nn.Dropout(0.25), nn.Linear(40, sensors))

    def forward(self, x):                               # x: 50 past minutes and the minute to predict
        h = self.read(x[:, :-1].transpose(1, 2))
        return self.say(torch.cat([h.mean(2), h.amax(2)], 1))


class Flows(nn.Module):
    """Bends the simple random hidden state a little, 20 times, so that it can take more shapes."""
    def __init__(self, size, count):
        super().__init__()
        self.w, self.u = nn.Parameter(torch.randn(count, size) * 0.01), nn.Parameter(torch.randn(count, size) * 0.01)
        self.b = nn.Parameter(torch.zeros(count))

    def forward(self, z):
        wu = (self.w * self.u).sum(1, keepdim=True)
        u = self.u + (nn.functional.softplus(wu) - 1 - wu) * self.w / ((self.w ** 2).sum(1, keepdim=True) + 1e-8)
        shape, z, bends = z.shape, z.flatten(0, -2), []
        for w, b, step in zip(self.w.unbind(), self.b.unbind(), u.unbind()):
            h = torch.tanh(torch.addmv(b, z, w))
            z = torch.addr(z, h, step)
            bends.append(h)
        change = 1 + (1 - torch.stack(bends, 1) ** 2) * (self.w * u).sum(1)
        return z.view(shape), torch.log(change.abs() + 1e-8).sum(1).view(shape[:-1])


class Omni(nn.Module):
    def __init__(self, sensors, hidden=32, latent=8, flows=20):
        super().__init__()
        def mlp(a, b):
            return nn.Sequential(nn.Linear(a, hidden), nn.PReLU(), nn.Linear(hidden, b))
        self.read, self.to_latent = nn.GRU(sensors, hidden, 2, batch_first=True), mlp(hidden, 2 * latent)
        self.flows = Flows(latent, flows)
        self.write, self.to_sensors = nn.GRU(latent, hidden, 2, batch_first=True), mlp(hidden, sensors)

    def forward(self, x):
        mean, log_spread = self.to_latent(self.read(x)[0]).chunk(2, dim=-1)
        z = mean + torch.randn_like(mean) * log_spread.exp()
        cost = 0.5 * (mean ** 2 + (2 * log_spread).exp() - 1 - 2 * log_spread).sum(-1)
        z, change = self.flows(z)
        return self.to_sensors(self.write(z)[0]), cost - change


NETWORK = {"autoencoder": Autoencoder, "cnn": Forecaster, "omni": Omni}


def rows_per_window(method):
    return WINDOW[method] + (method == "cnn")           # the CNN also needs the minute that it predicts


def _loss(method, net, x):
    if method == "omni":
        rebuilt, cost = net(x)
        return 0.5 * ((rebuilt - x) ** 2).sum((1, 2)).mean() + 0.01 * cost.sum(1).mean()
    return ((net(x) - x[:, -1]) ** 2).mean()


def train(method, recordings, seed, patience=3, batch=512):
    """Learn from normal recordings only. One in five is kept to decide when to stop.

    The published batch is 128 windows. We use 512, which is four times faster on a small GPU.
    """
    torch.manual_seed(seed)
    order = np.random.default_rng(seed).permutation(len(recordings))
    held = set(order[:max(1, len(order) // 5)])
    need = rows_per_window(method)
    data = torch.from_numpy(np.concatenate(recordings)).to(DEVICE)
    starts, first = {True: [], False: []}, 0
    for i, r in enumerate(recordings):                  # a window never crosses from one recording into the next
        starts[i in held].append(np.arange(first, first + len(r) - need + 1))
        first += len(r)
    learn, test = (torch.from_numpy(np.concatenate(starts[k])).to(DEVICE) for k in (False, True))
    steps = torch.arange(need, device=DEVICE)
    net = NETWORK[method](data.shape[1]).to(DEVICE)
    optimizer = torch.optim.Adam(net.parameters(), lr=RATE[method], weight_decay=1e-5, fused=True)
    schedule = torch.optim.lr_scheduler.StepLR(optimizer, 5, 0.75 if method == "cnn" else 0.9)
    best, best_state, waited = np.inf, None, 0
    for epoch in range(1, ROUNDS[method] + 1):
        net.train()
        for chosen in learn[torch.randperm(len(learn), device=DEVICE)].split(batch):
            if len(chosen) < 2:
                continue
            optimizer.zero_grad()
            _loss(method, net, data[chosen[:, None] + steps]).backward()
            nn.utils.clip_grad_norm_(net.parameters(), 10)
            optimizer.step()
        schedule.step()
        net.eval()
        with torch.no_grad():
            error = np.mean([_loss(method, net, data[c[:, None] + steps]).item() for c in test.split(1024)])
        waited = 0 if error < best else waited + 1
        if error < best:
            best, best_state = error, {k: v.clone() for k, v in net.state_dict().items()}
        if waited == patience:
            break
    net.load_state_dict(best_state)
    return net.eval(), epoch, best


@torch.no_grad()
def errors(method, net, x):
    """Squared error for every minute and sensor. The first minutes have no past, so they get no error."""
    data, need = torch.from_numpy(x).to(DEVICE), rows_per_window(method)
    torch.manual_seed(0)
    result = []
    for first in torch.arange(len(x) - need + 1, device=DEVICE).split(1024):
        w = data[first[:, None] + torch.arange(need, device=DEVICE)]
        guess = net(w)[0][:, -1] if method == "omni" else net(w)
        result.append((guess - w[:, -1]) ** 2)
    late = torch.cat(result).cpu().numpy()
    return np.vstack([np.zeros((need - 1, x.shape[1]), "float32"), late])


# ---------------------------------------------------------------- KMeansAD

def kmeans_errors(x, seed=0, groups=10, window=WINDOW["kmeans"]):
    """Squared distance of every window to the nearest group, shared out to its minutes and sensors.

    The published version also rescales every window. On this data that hides the failures (VUS-PR 0.26
    instead of 0.55), so we leave it out.
    """
    w = sliding_window_view(x, window, axis=0).transpose(0, 2, 1)                 # windows, minutes, sensors
    flat = w.reshape(len(w), -1)
    model = KMeans(groups, n_init=1, random_state=seed).fit(flat)
    far = ((flat - model.cluster_centers_[model.labels_]) ** 2).reshape(w.shape).mean(1)     # windows, sensors
    total = np.vstack([np.zeros((1, x.shape[1])), far.cumsum(0)])                 # average of all windows at a minute
    minute = np.arange(len(x))
    first, last = np.maximum(minute - window + 1, 0), np.minimum(minute, len(w) - 1) + 1
    return ((total[last] - total[first]) / (last - first)[:, None]).astype("float32")


# ---------------------------------------------------------------- run on all open recordings

def _shrink(recording, wrong):
    """Keep what the tests need: one score per minute, and the error of each sensor during each failure."""
    if wrong.shape[1] > 171:                            # value and gap column of one sensor belong together
        wrong = wrong[:, :171] + wrong[:, 171:]
    small = {"score": wrong.mean(1).astype("float32")}
    for name, original in [("corrected", False), ("original", True)]:
        small[name] = [wrong[slice(*recording.values.index.slice_indexer(e["start"], e["end"]).indices(len(wrong))[:2])].mean(0)
                       for e in events(failures(recording, original))]
    return small


def run(method, scale, seed, gaps=False):
    """Score all open recordings. A normal recording is never scored by a network that learned from its part."""
    name = f"{method}-{scale}{'-gaps' if gaps else ''}-{seed}"
    path = SAVED / f"{name}.pkl"
    if path.exists():
        return name
    began, table = time.time(), catalog().query("part != 'locked'")
    box = {i: load(i) for i in table.index}
    result, note = {}, ""
    for part in PARTS:
        normal = table.index[(table["kind"] == "normal") & (table["part"] != part)]
        usual = None
        if scale == "normal":
            rows = np.concatenate([fill(box[i].values) for i in normal])
            usual = rows.mean(0), rows.std(0)
        if method != "kmeans":
            net, epoch, error = train(method, [prepare(box[i].values, scale, usual, gaps) for i in normal], seed)
            note += f" {epoch}"
        for i in table.index[table["part"] == part]:
            x = prepare(box[i].values, scale, usual, gaps)
            wrong = kmeans_errors(x, seed) if method == "kmeans" else errors(method, net, x)
            result[i] = _shrink(box[i], wrong)
        print(f"{name}: part {part} of 5 done, {time.time() - began:.0f} s", flush=True)
    SAVED.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pickle.dumps(result))
    print(f"{name} finished in {time.time() - began:.0f} s. Rounds of training:{note or ' none'}", flush=True)
    return name


def read(name):
    return pickle.loads((SAVED / f"{name}.pkl").read_bytes())


if __name__ == "__main__":
    for s in (1, 2, 3):
        for m in sys.argv[1:] or ["autoencoder", "cnn", "kmeans", "omni"]:
            run(m, "own", s)
            run(m, "normal", s)
            run(m, "own", s, gaps=True)
            run(m, "normal", s, gaps=True)
