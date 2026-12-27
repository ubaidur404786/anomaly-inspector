"""Everything the page "How it works" needs to show SEA-Net at work, in use and while it learns.

    python -m src.export_seanet_flow          (about five minutes on a graphics card)

In use     the weights of the network of the app. The browser calculates every layer itself.
Learning   the same training again, with the same seed, and a picture after every round. The first training did
           not save such pictures. The people of the test are not used, and the app keeps its network.
"""
import json
from pathlib import Path

import numpy as np
import torch

from src import patients as P
from src.explain import top_moments

OUT = Path("app/public/data/flow")
SEED, STEP = 0, 3                                       # every third moment is enough to draw
# Picked by hand: one strange beat near the middle. (record, second, may it learn from this person?)
PIECES = {"seen": (119, 10), "unseen": (106, 450), "calm": (112, 300)}
LAYERS = ["feature_extractor.stem", *[f"feature_extractor.blocks.{i}" for i in range(4)],
          "pool.attention_head", "pool.instance_classifier"]
Original, judge = P.SEANet, P.judge


def save_weights(model):
    """All numbers of the network in one file, and a list that says where each one starts."""
    lists, places, at = [], {}, 0
    for name, w in model.state_dict().items():
        if "num_batches" in name:
            continue
        w = w.detach().cpu().numpy().astype("<f4")
        places[name.replace("feature_extractor.", "").replace("pool.", "")] = {"at": at, "shape": list(w.shape)}
        lists.append(w.ravel())
        at += w.size
    (OUT / "seanet.bin").write_bytes(np.concatenate(lists).tobytes())
    return places


class Watch:
    """`train_seanet` judges all people of `choose` after each round. We use that moment to look at the network."""

    def __init__(self, learn, choose):
        self.people = {r: p for r, p in zip(P.LEARN + P.CHOOSE, learn + choose)}
        self.count, self.rounds, self.net = len(choose), [], None
        tables = [P.window_table(b, len(s) / P.RATE).query("clear") for _, s, b in choose]
        self.checks = [(s, t["start"].to_numpy(), t["abnormal"].to_numpy()) for (_, s, _), t in zip(choose, tables)]
        draw = np.random.default_rng(1)                 # twelve strange and twelve normal pieces of new people
        rows = [(i, k) for i, c in enumerate(self.checks) for k in range(len(c[1]))]
        bad = [r for r in rows if self.checks[r[0]][2][r[1]]]
        good = [r for r in rows if not self.checks[r[0]][2][r[1]]]
        self.some = [bad[i] for i in draw.choice(len(bad), 12, False)] + [good[i] for i in draw.choice(len(good), 12, False)]

    def build(self, **options):
        self.net = Original(**options).to(P.DEVICE)
        self.look([judge(self.net, s, starts)[0] for s, starts, _ in self.checks])
        self.scores = []
        return self.net

    def judge(self, model, signal, starts):
        answer = judge(model, signal, starts)
        self.scores.append(answer[0])
        if len(self.scores) == self.count:
            self.look(self.scores)
            self.scores = []
        return answer

    def look(self, scores):
        truth = torch.tensor(np.concatenate([c[2] for c in self.checks]), dtype=torch.float32)
        new = torch.nn.functional.binary_cross_entropy_with_logits(torch.tensor(np.concatenate(scores)), truth).item()
        pieces = {}
        for name, (record, second) in PIECES.items():
            score, moments = judge(self.net, self.people[record][1], [second])
            pieces[name] = {"score": round(float(score[0]), 2), "moments": [round(float(v), 2) for v in moments[0][::STEP]],
                            "top": np.flatnonzero(top_moments(moments[0])[::STEP]).tolist()}
        push = {}
        for layer in LAYERS:
            grads = [p.grad for k, p in self.net.named_parameters() if k.startswith(layer) and p.grad is not None]
            push[layer.split(".", 1)[1]] = round(float(torch.sqrt(sum((g ** 2).sum() for g in grads))), 5) if grads else 0
        filters = [[round(float(v), 4) for v in b.weight[0, 0].detach().cpu()]
                   for b in self.net.feature_extractor.blocks[0].units[0]["branches"]]
        self.rounds.append({"loss": None, "new": round(new, 4), "area": round(P.pr_auc(np.concatenate(scores), truth.numpy()), 4),
                            "pieces": pieces, "some": [round(float(scores[i][k]), 2) for i, k in self.some], "push": push, "filters": filters})
        print(f"round {len(self.rounds) - 1:2d} of 25   mistake on new people {new:.3f}", flush=True)


def train_again():
    print("reading", len(P.LEARN) + len(P.CHOOSE), "people", flush=True)
    learn, choose = [P.load_patient(r) for r in P.LEARN], [P.load_patient(r) for r in P.CHOOSE]
    watch = Watch(learn, choose)
    P.SEANet, P.judge = watch.build, watch.judge
    try:
        _, history = P.train_seanet(learn, choose, SEED)
    finally:
        P.SEANet, P.judge = Original, judge
    for row, loss in zip(watch.rounds[1:], history["training loss"]):
        row["loss"] = round(loss, 4)
    pieces = {}
    for name, (record, second) in PIECES.items():
        _, signal, beats = watch.people[record]
        inside = beats[beats["second"].between(second, second + P.SECONDS, inclusive="left")]
        pieces[name] = {"signal": [round(float(v), 2) for v in P.cut(signal, [second])[0, 0].cpu().numpy()[::STEP]],
                        "strange": [round(float(s - second), 2) for s in inside.loc[inside["abnormal"], "second"]]}
    return {"learn": len(P.LEARN), "choose": len(P.CHOOSE), "test": len(P.TEST), "pieces": pieces, "rounds": watch.rounds}, history


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    model, first = P.get_seanet("top", None, None, SEED, 0.1)
    result = {"weights": save_weights(model)}
    result["training"], again = train_again()
    for name in first:
        print(f"{name}: largest difference to the first training {np.abs(first[name] - again[name]).max():.4f}")
    result["training"]["kept"] = int(again["check PR-AUC"].idxmax())
    print("best round: first", first["check PR-AUC"].idxmax(), "again", result["training"]["kept"])
    (OUT / "seanet.json").write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    for f in OUT.glob("seanet.*"):
        print(f, f"{f.stat().st_size / 1e3:.0f} kB")
