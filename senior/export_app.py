"""Prepare eight real recordings and the network for the app.

    python -m senior.export_app          (after python -m senior.train)

The recordings come from the final test, so the network has never learned from them. They were picked by hand
to show every kind of failure, one normal day and two mistakes. The browser gets the raw readings and runs the
network itself. The report is written here, from the same scores.
"""
import json
import pickle
import shutil
import warnings

import numpy as np
import pandas as pd
import torch
from torch import nn

from senior import data, facts, final, grid, peers, trust
from senior.data import DISKS, ROOT, SHAD, catalog, load

APP = ROOT / "app/public/data"
OUT = APP / "storage"
RUN = ("C", 1)
SAMPLES = ["1774587691", "1773767785", "1773343565", "1774292005", "1774936591", "1774026232", "1774844998", "1775270764"]


def plain(text):
    """g2disk01 -> 3. A visitor does not need the group of a disk."""
    for number, disk in enumerate(DISKS, 1):
        text = text.replace(disk, str(number))
    return text


def title(problem):
    """Server 2, disk 3 stopped reporting"""
    name = plain(data.part_name(problem["part"]))
    return f"{name[0].upper() + name[1:]} {facts.HAPPENED[problem['kind']]}"


class Alone(nn.Module):
    """One reader with everything around it: divide by the usual size, cut off extreme values, score every minute."""

    def __init__(self, reader, size):
        super().__init__()
        self.reader = reader
        self.register_buffer("size", torch.from_numpy(size))

    def forward(self, x):
        return self.reader((x / self.size).clamp(-grid.LIMIT, grid.LIMIT))


def save_networks():
    net, sizes = trust.networks("locked")[RUN]
    for name, reader, size in zip(("servers", "disks"), net.readers, sizes):
        model = Alone(reader, size).to("cpu").eval()
        example = torch.zeros(3 if name == "servers" else 12, size.shape[1], 1000)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            torch.onnx.export(model, (example,), str(APP / f"models/storage-{name}.onnx"), input_names=["x"], output_names=["score"],
                              dynamic_shapes=({2: torch.export.Dim("minutes", min=200, max=4096)},), dynamo=True, external_data=False, verbose=False)


def milliseconds(moment):
    return int(pd.Timestamp(moment).value // 1_000_000)


def answer(card, recording):
    """Our report and the true answer, always apart."""
    _, parts, _ = facts.compare(card, recording)
    named = {(m["part"], i) for i, m in enumerate(parts) if m["named"]}
    truth = data.failures(recording)
    return {
        "severity": card["severity"].lower(), "customers": facts.customers_text(card) if card["problems"] else "",
        "problems": [{"part": p["part"], "kind": p["kind"], "sure": p["sure"], "start": milliseconds(p["start"]), "end": milliseconds(p["end"]) + 60000,
                      "what": title(p), "why": facts.why(p), "first": facts.FIRST_CHECK[p["kind"]]} for p in card["problems"]],
        "truth": [{"part": t.part, "kind": {v: k for k, v in facts.KINDS.items()}[peers.failure_name(recording.info)], "start": milliseconds(t.start),
                   "end": milliseconds(t.end), "found": (t.part, i) in named} for i, t in enumerate(truth.itertuples())]}


def save_recording(name, number, card):
    recording = load(name)
    values = recording.values
    start = milliseconds(values.index[0])
    minute = np.round((values.index - values.index[0]) / pd.Timedelta("1min")).astype("uint16").to_numpy()
    raw = values.to_numpy("float32").T                          # one sensor after the other
    info = {"id": name, "start": start, "sensors": list(values.columns), "limit": final.alarm_line(f"{RUN[0]}-{RUN[1]}", "locked"),
            **answer(card, recording),
            "arrays": {"values": {"type": "float32", "at": 0, "length": raw.size}, "minute": {"type": "uint16", "at": raw.nbytes, "length": len(minute)}}}
    (OUT / f"{name}.json").write_text(json.dumps(info))
    (OUT / f"{name}.bin").write_bytes(raw.tobytes() + minute.tobytes())
    downloads = values["s3_throughput_out_bytes"].to_numpy()
    line = [np.nan_to_num(np.nanmean(piece) if np.isfinite(piece).any() else 0) for piece in np.array_split(downloads, 60)]
    return {"id": name, "name": f"Recording {number}", "start": start, "hours": round(float(minute[-1]) / 60, 1),
            "line": [round(float(v / max(line)), 3) for v in line]}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    save_networks()
    cards = {c["id"]: c for c in final.cards(f"exact-{RUN[1]}")}
    scores = pickle.loads((final.SAVED / "locked/grids.pkl").read_bytes())[RUN]
    with data.opened():                                         # only to show them. Nothing is learned or chosen here
        index = [save_recording(name, number, cards[name]) for number, name in enumerate(SAMPLES, 1)]
    (OUT / "index.json").write_text(json.dumps(index))
    # the browser must give the same scores as Python: tests/storage.test.ts
    check = {name: {"every": 23, "scores": np.round(scores[name][:, ::23], 4).astype(float).tolist()} for name in SAMPLES}
    (ROOT / "app/tests/fixtures/storage.json").write_text(json.dumps(check))
    shutil.copy(SHAD / "LICENSE", OUT / "LICENSE.txt")
    (OUT / "README.md").write_text(
        "# Eight recordings from SHAD\n\n"
        "Source: [SHAD](https://github.com/scality/shad) by Inria and Scality, commit `0f1a715`. Licence: AGPL-3.0, see `LICENSE.txt`.\n\n"
        "What we changed: the readings are the same, but stored as 32-bit numbers in one file for each recording. "
        "The failure times are moved about 11 minutes earlier, because the original labels start too late "
        "(see `senior/notebooks/01_data_and_traps.ipynb`). Made by `senior/export_app.py`.\n", encoding="utf-8")
    print(f"{sum(f.stat().st_size for f in OUT.iterdir()) / 1e6:.1f} MB saved in {OUT.relative_to(ROOT)}")
