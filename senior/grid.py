"""SEA-Net on a grid: one score for each part and each minute.

SEA-Net (https://arxiv.org/abs/2610.17939) scores every minute of ONE signal and averages the highest minutes.
Here a small shared network reads all 15 parts (3 servers, 12 disks), so the answer names the minute AND the part.

    input     every part in three views: against its twins, against its own past, missing readings
    reader    a TCN with short, medium and long filters. It looks only at the past, as a live alarm must
    judge     Multiple Instance Learning: the alarm is the average of the highest minutes of the worst part

What the network is told (the level):
    A   only normal recordings. It practises on invented failures
    B   "something broke in these two hours", as in an old support ticket. No part, no exact minute
    B+  B together with the invented failures of A
    C   the exact part and minutes

    python -m senior.grid            trains and scores everything (three runs each)
"""
import pickle
import sys
import time
import zlib

import numpy as np
import pandas as pd
import torch
from torch import nn
from torch.nn import functional as F

from senior.data import DISKS, READY, SERVERS, catalog, failures, load
from senior.peers import DISK_PARTS, events

SAVED = READY / "grid"
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
PARTS = SERVERS + DISK_PARTS
FOLDS = ["1", "2", "3", "4", "5"]
VIEWS = ["against twins", "against own past", "missing"]
SMALL = {"bytes": 10_000, "milliseconds": 0.05, "ratio": 0.01, "seconds": 0.001}      # stops the logarithm near zero
TICKET = 120                # minutes: "something broke in these two hours"
TOP = 10                    # the alarm is the average of the 10 highest minutes
LIMIT = 6.0                 # values further away than this do not count more


# ---------------------------------------------------------------- the input

def part_sensors(columns):
    """Sensors that every server has, and sensors that every disk has. The names have no server and no disk."""
    own = [c[len("store1-"):] for c in columns if c.startswith("store1-")]
    disk = [c[len(DISKS[0]) + 1:] for c in own if c.startswith(DISKS[0] + "-")]
    own = [c for c in own if not c.startswith(tuple(DISKS))]
    return own + [f"data disks-{c}" for c in disk], disk


def _against_past(x):
    """Each value minus the middle of all values up to this minute. The future is never used."""
    past = pd.DataFrame(x.reshape(len(x), -1)).expanding(min_periods=10).median().to_numpy()
    return x - past.reshape(x.shape)


def _average(x, axis):
    """The average without the gaps. Only gaps: a gap."""
    count = (~np.isnan(x)).sum(axis)
    return np.where(count > 0, np.nansum(x, axis) / np.maximum(count, 1), np.nan)


def _views(x, neighbours_missing):
    """x: minutes, servers, ..., sensors. Returns the three views on a new last axis."""
    twins = np.stack([_average(np.delete(x, s, axis=1), 1) for s in range(3)], 1)
    missing = np.isnan(x).astype(float) - neighbours_missing
    views = np.stack([_against_past(x - twins), _against_past(x), missing], -1)
    return np.nan_to_num(views).astype("float32")


def describe(values):
    """Turn one recording into the input of the network: (3 servers, channels, minutes) and (12 disks, channels, minutes).

    All sizes are logarithms, so "twice as much" is the same step for a small and for a big sensor.
    Missing is a difference too. If a server and its twins are all silent, or a disk and its server, it is 0.
    """
    own, disk = part_sensors(values.columns)

    def table(name):
        small = next((v for k, v in SMALL.items() if name.endswith(k)), 1)
        return np.log(np.clip(values[name].to_numpy("float64"), 0, None) + small)

    disks = np.stack([np.stack([np.stack([table(f"{s}-{d}-{k}") for k in disk], -1) for d in DISKS], 1) for s in SERVERS], 1)
    single = [k for k in own if not k.startswith("data disks-")]
    servers = np.stack([np.stack([table(f"{s}-{k}") for k in single], -1) for s in SERVERS], 1)
    servers = np.concatenate([servers, _average(disks, 2)], -1)              # the four data disks as one average
    gone = np.isnan(servers).astype(float)
    server_views = _views(servers, np.stack([np.delete(gone, s, axis=1).mean(1) for s in range(3)], 1))
    disk_views = _views(disks, gone[:, :, :len(single)].mean(-1)[:, :, None, None])
    t = len(values)
    return (server_views.reshape(t, 3, -1).transpose(1, 2, 0),
            disk_views.reshape(t, 12, -1).transpose(1, 2, 0))


def usual_size(inputs):
    """How big each channel normally is, learned from normal recordings. Missing keeps its own size."""
    sizes = []
    for kind in (0, 1):
        x = np.concatenate([i[kind][:, :, ::5] for i in inputs], 2)
        size = np.sqrt((np.clip(x, *np.quantile(x, [0.005, 0.995], axis=(0, 2))[:, None, :, None]) ** 2).mean((0, 2)))
        size[2::3] = 1 / 3
        sizes.append(np.maximum(size, 0.05)[None, :, None].astype("float32"))
    return sizes


# ---------------------------------------------------------------- the network

class Block(nn.Module):
    """The block of SEA-Net: three filter lengths at the same time, a narrow middle, and a shortcut."""

    def __init__(self, d, gap, dropout, past_only, kernels=(5, 11, 23), ratio=4):
        super().__init__()
        self.gap, self.past_only, self.kernels = gap, past_only, kernels
        self.branches = nn.ModuleList(nn.Conv1d(d, d, k, dilation=gap, groups=d) for k in kernels)
        self.mix = nn.Sequential(nn.Conv1d(d, d // ratio, 1), nn.Conv1d(d // ratio, d, 1), nn.BatchNorm1d(d),
                                 nn.ReLU(), nn.Dropout(dropout))

    def forward(self, x):
        y = 0
        for k, branch in zip(self.kernels, self.branches):
            reach = (k - 1) * self.gap
            y = y + branch(F.pad(x, (reach, 0) if self.past_only else (reach // 2, reach - reach // 2)))
        return F.relu(x + self.mix(y))


class Reader(nn.Module):
    """TCN: turns the sensors of ONE part into one score for every minute. All parts of a kind share it."""

    def __init__(self, channels, d=32, blocks=3, dropout=0.2, past_only=True):
        super().__init__()
        self.lose = nn.Dropout1d(0.1)               # sometimes a whole sensor is hidden, so no single sensor decides
        self.start = nn.Conv1d(channels, d, 1)
        self.blocks = nn.Sequential(*[Block(d, 2 ** i, dropout, past_only) for i in range(blocks)])
        self.gate = nn.Sequential(nn.Conv1d(d, 8, 1), nn.Tanh(), nn.Conv1d(8, 1, 1), nn.Sigmoid())
        self.score = nn.Conv1d(d, 1, 1)
        nn.init.constant_(self.score.bias, -2.0)    # at the start: "probably nothing is broken"

    def forward(self, x):                           # parts, channels, minutes
        h = self.blocks(F.relu(self.start(self.lose(x))))
        return (self.gate(h) * self.score(h))[:, 0]


class Grid(nn.Module):
    """Input: servers (B, 3, channels, T) and disks (B, 12, channels, T). Output: scores (B, 15, T)."""

    def __init__(self, server_channels, disk_channels, hide=None, **options):
        super().__init__()
        self.hide = hide                            # a view that the network must not see, for the test "without twins"
        self.readers = nn.ModuleList([Reader(server_channels, **options), Reader(disk_channels, **options)])

    def forward(self, servers, disks):
        if self.hide is not None:
            servers, disks = servers.clone(), disks.clone()
            servers[:, :, self.hide::3], disks[:, :, self.hide::3] = 0, 0
        scores = [r(x.flatten(0, 1)).view(len(x), x.shape[1], -1) for r, x in zip(self.readers, (servers, disks))]
        return torch.cat(scores, 1)


def highest(scores, top=TOP):
    """The average of the highest minutes. `top=None` is the plain average of all minutes."""
    if top is None:
        return scores.mean(-1)
    return scores.topk(min(top, scores.shape[-1]), dim=-1).values.mean(-1)


# ---------------------------------------------------------------- invented failures (level A)

def invent(servers, disks, rng, smallest=0.5):
    """Break a random part of a normal recording. Returns the true part and the first and last minute.

    We use no knowledge of the real failures: a random part, a random time, a random length, and either silence
    or a random push on random sensors. Sometimes the twins feel it too, but less.
    Sometimes ALL servers change together. That is only a busy hour, so nothing is broken.
    """
    minutes, server_views = servers.shape[-1], servers.view(3, -1, 3, servers.shape[-1])
    disk_views = disks.view(3, 4, -1, 3, minutes)
    if rng.random() < 0.5:                                                    # a busy hour
        a = int(rng.integers(0, minutes - 60))
        b = a + int(rng.integers(20, 240))
        push = torch.from_numpy(rng.normal(0, 2, server_views.shape[1]).astype("float32")).to(servers)
        server_views[:, :, 1, a:b] += push[None, :, None]
    length = int(np.exp(rng.uniform(np.log(5), np.log(300))))
    first = int(rng.integers(30, minutes - length - 1))
    now, part = slice(first, first + length), int(rng.integers(0, 2)) * 3
    server = int(rng.integers(0, 3))
    disk = int(rng.integers(0, 4)) if part else None
    silent = rng.random() < 0.4
    twins = [s for s in range(3) if s != server]
    if silent:
        if disk is None:
            server_views[server, :, :2, now], server_views[server, :, 2, now] = 0, 3
            server_views[twins, :, 2, first:first + length] -= 1.5
            disk_views[server, :, :, :, now] = 0
        else:
            disk_views[server, disk, :, :2, now], disk_views[server, disk, :, 2, now] = 0, 3
    else:
        target = server_views if disk is None else disk_views[:, disk]
        many = target.shape[1]
        size = np.exp(rng.uniform(np.log(smallest), np.log(5), many)) * rng.choice([-1, 1], many)      # small and big
        changes = rng.random(many) < rng.uniform(0.1, 0.8)
        changes[rng.integers(0, many)] = True                                 # at least one sensor changes
        push = size * changes
        grow = np.linspace(0.2, 1, length) if rng.random() < 0.4 else np.ones(length)
        step = torch.from_numpy((push[:, None] * grow).astype("float32")).to(servers)
        shared = rng.uniform(0, 0.8) if rng.random() < 0.5 else 0.0           # how much the twins feel
        target[server, :, 0, now] += step * (1 - shared)
        target[server, :, 1, now] += step
        target[twins, :, 0, first:first + length] -= step * (1 - shared) / 2
        target[twins, :, 1, first:first + length] += step * shared
    return (server if disk is None else 3 + 4 * server + disk), first, first + length


# ---------------------------------------------------------------- learning

def tickets(happened, minutes, rng):
    """For every event a window of two hours that holds it (longer if the event is longer): (first, after)."""
    result = []
    for first, after in happened:
        free = max(TICKET - (after - first), 20)
        start = max(0, first - int(rng.integers(0, free + 1)))
        result.append((start, min(minutes, max(start + TICKET, after))))
    return result


def _bag_loss(scores, broken, top):
    """MIL. `broken`: the windows in which something broke. Everywhere else every part must be calm."""
    minutes, loss_bad, calm = scores.shape[-1], [], torch.ones(scores.shape[-1], dtype=torch.bool, device=scores.device)
    for first, after in broken:
        worst = highest(scores[:, first:after], top).max()                    # the worst part speaks for the window
        loss_bad.append(F.softplus(-worst))
        calm[max(0, first - 5):after + 30] = False                            # the reader still remembers it for a while
    quiet = scores[:, calm]
    pieces = quiet[:, :quiet.shape[1] // TICKET * TICKET].reshape(len(scores), -1, TICKET)
    loss_good = F.softplus(highest(pieces, top)).mean() if pieces.shape[1] else scores.sum() * 0
    return loss_bad, loss_good


def _exact_loss(scores, truth):
    """Level C: every part and every minute has its own answer."""
    loss = F.binary_cross_entropy_with_logits(scores, truth, reduction="none")
    bad = loss[truth > 0]
    return ([bad.mean()] if len(bad) else []), loss[truth == 0].mean() * 5


def seed_of(*words):
    return zlib.crc32(" ".join(map(str, words)).encode())


def learn(level, box, names, seed, rounds=20, batch=8, past_only=True, top=TOP, rate=2e-3,
          practice=0.4, smallest=0.5, hide=None, log=None):
    """Train one network. `box[name]` holds servers, disks, truth, happened.

    practice: with level B+, the network sees only invented failures for this share of the rounds, and then the tickets too.
    First it learns to point at one part. Without this start, a ticket can teach it to blame the neighbour.
    """
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    first = box[names[0]]
    net = Grid(first["servers"].shape[1], first["disks"].shape[1], hide=hide, past_only=past_only).to(DEVICE)
    optimizer = torch.optim.AdamW(net.parameters(), lr=rate, weight_decay=1e-2)
    normal = [n for n in names if not box[n]["happened"]]
    pool = normal if level == "A" else list(names)
    steps = max(1, len(pool) * (2 if level == "A" else 1) // batch)
    plan = torch.optim.lr_scheduler.OneCycleLR(optimizer, rate, total_steps=rounds * steps)
    for number in range(rounds):
        net.train()
        order, total = rng.permutation(np.resize(pool, steps * batch)), 0.0
        for chosen in order.reshape(steps, batch):
            jobs = [(n, False) for n in chosen]
            if level == "A" or (level == "B+" and number < practice * rounds):
                chosen = chosen if level == "A" else rng.choice(normal, batch + batch // 2)
                jobs = [(n, rng.random() < 0.7) for n in chosen]
            elif level == "B+":
                jobs += [(n, True) for n in rng.choice(normal, batch // 2)]
            short = min(box[n]["servers"].shape[-1] for n, _ in jobs)
            inputs, answers = [], []
            for name, fake in jobs:
                b = box[name]
                cut = int(rng.integers(0, b["servers"].shape[-1] - short + 1))
                servers, disks = b["servers"][..., cut:cut + short].clone(), b["disks"][..., cut:cut + short].clone()
                if fake:
                    answers.append(("fake", invent(servers, disks, rng, smallest)))
                elif level == "C":
                    answers.append(("exact", b["truth"][:, cut:cut + short]))
                else:
                    seen = [(max(f - cut, 0), min(a - cut, short)) for f, a in b["happened"]]
                    answers.append(("ticket", tickets([(f, a) for f, a in seen if a > f], short, rng)))
                inputs.append((servers.clamp(-LIMIT, LIMIT), disks.clamp(-LIMIT, LIMIT)))
            scores = net(torch.stack([i[0] for i in inputs]), torch.stack([i[1] for i in inputs]))
            bad, good = [], []
            for s, (kind, answer) in zip(scores, answers):
                if kind == "fake":
                    truth = torch.zeros_like(s)
                    truth[answer[0], answer[1]:answer[2]] = 1
                    more_bad, more_good = _exact_loss(s, truth)
                elif kind == "exact":
                    more_bad, more_good = _exact_loss(s, answer)
                else:
                    more_bad, more_good = _bag_loss(s, answer, top)
                bad += more_bad
                good.append(more_good)
            loss = torch.stack(good).mean() + (torch.stack(bad).mean() if bad else 0)
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            optimizer.step()
            plan.step()
            total += loss.item() / steps
        if log is not None:
            log.append(total)
    return net.eval()


# ---------------------------------------------------------------- prepare, train, score, save

def prepare(table):
    """The input and the answers of every recording of `table`."""
    box = {}
    for name in table.index:
        recording = load(name)
        index, truth = recording.values.index, np.zeros((15, len(recording.values)), "float32")
        found = failures(recording)
        for f in found.itertuples():
            truth[PARTS.index(f.part), index.searchsorted(f.start):index.searchsorted(f.end, "right")] = 1
        happened = [(int(index.searchsorted(e["start"])), int(index.searchsorted(e["end"], "right"))) for e in events(found)]
        servers, disks = describe(recording.values)
        box[name] = {"servers": servers, "disks": disks, "truth": truth, "happened": happened}
    return box


def ready(box, sizes):
    """Divide by the usual size and move everything to the graphics card."""
    result = {}
    for name, b in box.items():
        servers, disks = (torch.from_numpy(np.clip(b[k] / s, -20, 20)).to(DEVICE) for k, s in zip(("servers", "disks"), sizes))
        result[name] = {"servers": servers, "disks": disks, "truth": torch.from_numpy(b["truth"]).to(DEVICE), "happened": b["happened"]}
    return result


@torch.no_grad()
def score(net, b):
    """The grid of one recording: 15 parts, minutes."""
    return net(b["servers"][None].clamp(-LIMIT, LIMIT), b["disks"][None].clamp(-LIMIT, LIMIT))[0].cpu().numpy()


def run(name, level, seed, box, table, **options):
    """Five networks. Every recording is scored by the network that did not learn from its part."""
    path = SAVED / f"{name}-{seed}.pkl"
    if path.exists():
        return
    began, result, logs = time.time(), {}, []
    for part in FOLDS:
        names = list(table.index[table["part"] != part])
        sizes = usual_size([(box[n]["servers"], box[n]["disks"]) for n in names if table.loc[n, "kind"] == "normal"])
        data, log = ready(box, sizes), []
        net = learn(level, data, names, seed_of(name, part, seed), log=log, **options)
        for n in table.index[table["part"] == part]:
            result[n] = score(net, data[n]).astype("float32")
        logs.append(log)
        SAVED.mkdir(parents=True, exist_ok=True)
        torch.save({"weights": net.state_dict(), "sizes": sizes, "options": options}, SAVED / f"{name}-{seed}-part{part}.pt")
        print(f"{name}, run {seed}: part {part} of 5 done, {time.time() - began:.0f} s, loss {log[0]:.2f} -> {log[-1]:.2f}", flush=True)
    path.write_bytes(pickle.dumps({"grids": result, "logs": logs}))


def read(name):
    return pickle.loads((SAVED / f"{name}.pkl").read_bytes())["grids"]


RUNS = {                                             # name: level and what is different
    "A": ("A", {}), "B": ("B", {}), "B+": ("B+", {}), "C": ("C", {}),
    "C both sides": ("C", {"past_only": False}), "B+ both sides": ("B+", {"past_only": False}),
    "B+ plain average": ("B+", {"top": None}), "B+ without twins": ("B+", {"hide": 0}),
    "C without twins": ("C", {"hide": 0}),
}

if __name__ == "__main__":
    open_part = catalog().query("part != 'locked'")
    everything = prepare(open_part)
    print("recordings ready", flush=True)
    for s in (1, 2, 3):
        for run_name in sys.argv[1:] or RUNS:
            run_level, different = RUNS[run_name]
            run(run_name, run_level, s, everything, open_part, **different)
