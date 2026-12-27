"""Everything the page "How it works" needs to show the SHAD network at work, in use and while it learns.

    python -m senior.export_flow          (after python -m senior.train; about two minutes on a graphics card)

In use     the weights of the network of the app. The browser calculates every layer itself.
Learning   practice run 1 again, with the same seed, and a picture after every round. The first training did not
           save such pictures. Only open recordings are used, and nothing is chosen here: the app keeps its network.
"""
import json
import pickle

import numpy as np
import torch
from torch.nn import functional as F

from senior import grid, trust
from senior.data import catalog
from senior.export_app import APP, RUN

OUT = APP / "flow"
PRACTICE = "1"                                              # the part that this practice run never learns from
SEEN, NEW = "1774026259", "1774478710"                      # both: a slow network for hours. Parts 2 and 1. Picked by hand
COLUMNS = 96
LAYERS = ["start", "blocks.0", "blocks.1", "blocks.2", "gate", "score"]


def save_weights():
    """All numbers of the network in one file, and a list that says where each one starts."""
    net, sizes = trust.networks("locked")[RUN]
    lists, places, at = [], {}, 0
    for kind, reader, size in zip(("servers", "disks"), net.readers, sizes):
        for name, w in [("size", torch.from_numpy(size))] + [(k, v) for k, v in reader.state_dict().items() if "num_batches" not in k]:
            w = w.detach().cpu().numpy().astype("<f4")
            places[f"{kind}.{name}"] = {"at": at, "shape": list(w.shape)}
            lists.append(w.ravel())
            at += w.size
    (OUT / "shad.bin").write_bytes(np.concatenate(lists).tobytes())
    return places


def small(rows):
    """15 parts, minutes -> the average chance in each of the columns, as 0 to 255."""
    return [[round(float(p.mean()) * 255) for p in np.array_split(r, COLUMNS)] for r in rows]


class Watch(list):
    """`grid.learn` adds the loss of each round to this list. We use that moment to look at the network."""

    def __init__(self, data, unseen):
        super().__init__()
        self.data, self.unseen, self.net, self.rounds = data, unseen, None, []

    def build(self, *channels, **options):
        self.net = Original(*channels, **options)
        self.look(None)
        return self.net

    def append(self, loss):
        super().append(loss)
        self.look(loss)

    @torch.no_grad()
    def look(self, loss):
        net = self.net.to(grid.DEVICE).eval()
        chance = {n: torch.sigmoid(torch.from_numpy(grid.score(net, self.data[n]))).numpy() for n in (SEEN, NEW)}
        new = []
        for n in self.unseen:
            b = self.data[n]
            bad, good = grid._exact_loss(net(b["servers"][None].clamp(-6, 6), b["disks"][None].clamp(-6, 6))[0], b["truth"])
            new.append((float(good), float(bad[0]) if bad else None))
        reader = net.readers[0]
        push = {}
        for layer in LAYERS:
            grads = [p.grad for k, p in reader.named_parameters() if k.startswith(layer) and p.grad is not None]
            push[layer] = round(float(torch.sqrt(sum((g ** 2).sum() for g in grads))), 5) if grads else 0
        filters = [[round(float(v), 4) for v in b.weight[FILTER, 0].cpu()] for b in reader.blocks[0].branches]
        self.rounds.append({"loss": None if loss is None else round(loss, 4),
                            "new": round(np.mean([g for g, _ in new]) + np.mean([b for _, b in new if b is not None]), 4),
                            "seen": small(chance[SEEN]), "unseen": small(chance[NEW]), "push": push, "filters": filters})


FILTER = 0
Original = grid.Grid


def practise():
    """`grid.run` for one part, with somebody watching."""
    table = catalog().query("part != 'locked'")
    box = grid.prepare(table)
    names = list(table.index[table["part"] != PRACTICE])
    sizes = grid.usual_size([(box[n]["servers"], box[n]["disks"]) for n in names if table.loc[n, "kind"] == "normal"])
    data = grid.ready(box, sizes)
    watch = Watch(data, list(table.index[table["part"] == PRACTICE]))
    grid.Grid = watch.build
    try:
        grid.learn("C", data, names, grid.seed_of("C", PRACTICE, 1), log=watch)
    finally:
        grid.Grid = Original
    before = pickle.loads((grid.SAVED / "C-1.pkl").read_bytes())["logs"][int(PRACTICE) - 1]
    print("largest difference to the first training:", max(abs(a - b) for a, b in zip(before, watch)))
    print("loss", [round(v, 2) for v in watch], "\nnew ", [r["new"] for r in watch.rounds])
    truth = {k: [[int(p.max()) for p in np.array_split(r, COLUMNS)] for r in box[n]["truth"]] for k, n in (("seen", SEEN), ("unseen", NEW))}
    return {"learned": len(names), "held": len(watch.unseen), "columns": COLUMNS, "truth": truth, "rounds": watch.rounds,
            "minutes": {k: len(box[n]["truth"][0]) for k, n in (("seen", SEEN), ("unseen", NEW))}}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    result = {"weights": save_weights(), "training": practise()}
    (OUT / "shad.json").write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    for f in OUT.iterdir():
        print(f, f"{f.stat().st_size / 1e3:.0f} kB")
