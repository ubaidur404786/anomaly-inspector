"""The final test: 44 locked recordings that no network and no limit has learned from.

    python -m senior.final rehearse     the same code on open part 5. It must repeat the numbers that we already have
    python -m senior.final train        learn from ALL open recordings, then write down the rules of the test
    python -m senior.final open         open the locked part, score everything, save

`open` stops if a program or a network was changed after the rules were written down.
Every limit (alarm, clear lead, normal day) comes from open recordings.
"""
import hashlib
import json
import pickle
import sys
import time

import numpy as np
import pandas as pd
import torch

from senior import boosting, data, evaluate, facts, grid, paper, peers, trust, writer
from senior.data import ROOT, catalog, load

SAVED = data.READY / "final"
RULES = ROOT / "senior/results/10_rules.json"
SEEDS = trust.SEEDS
INPUTS = {"own": ("own", False), "normal": ("normal", False), "own-gaps": ("own", True), "normal-gaps": ("normal", True)}
KNOWN = [f"{m}-{i}" for m in ("autoencoder", "cnn", "kmeans", "omni") for i in INPUTS]
BOTH_LABELS = ["ours", *trust.LEVELS, "autoencoder-own", "autoencoder-own-gaps", "kmeans-own"]      # also with the original labels
CODE = ["data", "peers", "paper", "grid", "boosting", "evaluate", "trust", "facts", "writer", "final"]

PROMISES = {                                    # written before the locked part was opened; the goals are from the plan
    "main answer with exact labels": "network C",
    "main answer without exact labels": "network B+ says when, the rules say where",
    "best known method on the open part": "autoencoder-own-gaps",
    "goal 1, when": "VUS-PR of network C at least as good as the best known method",
    "goal 2, where": "a broken part in first place in more than 85% of the events (network C, time given)",
    "goal 3, what": "F1 over 0.90 for type, pattern and severity (exact labels)",
    "goal 4, report": "no template report says something that is not on its card",
    "expected": {"when": 0.92, "where": 0.94, "type": 0.92, "pattern": 0.86, "severity": 0.86},
    "language model of the paper": "the published Gemini run on the same recordings: type, and is its sensor inside a broken part",
    "labels": "corrected clock (notebook 01); the original labels are reported too",
    "rule": "nothing is changed after the opening. What fails is reported",
}


# ---------------------------------------------------------------- who learns, who is tested

def split(held):
    """(recordings to learn from, recordings to test). The locked part is never in the first table."""
    table = catalog()
    return table[~table["part"].isin(["locked", held])], table[table["part"] == held]


def rule_limits(learn):
    normal = learn.index[learn["kind"] == "normal"]
    return peers.learn_limits(pd.DataFrame([peers.extremes(load(i).values) for i in normal]))


def _open_when(run):
    """The saved table of the open recordings. Every score comes from a network that did not learn from that recording."""
    when, _ = evaluate.kept(run, catalog().query("part != 'locked'"), None)
    return when


def alarm_line(run, held, allowed=0.05):
    """The limit that 5% of the normal recordings cross. The tested part has no say."""
    when = _open_when(run)
    return float(when.loc[(when["failure"] == "normal") & (when["part"] != held), "highest"].quantile(1 - allowed))


# ---------------------------------------------------------------- learn from all open recordings

def _trained(kind, name, held):
    return SAVED / held / kind / f"{name}.pkl"


def _save(path, thing):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pickle.dumps(thing))


def train_known(learn, held, methods=KNOWN, seeds=SEEDS):
    """The methods of the paper. KMeansAD needs no training."""
    normal, began = learn.index[learn["kind"] == "normal"], time.time()
    raw = {i: load(i).values for i in normal}
    rows = np.concatenate([paper.fill(v) for v in raw.values()])
    usual = rows.mean(0), rows.std(0)
    for name in methods:
        method, _, how = name.partition("-")
        scale, gaps = INPUTS[how]
        for seed in seeds:
            path = _trained("known", f"{name}-{seed}", held)
            if path.exists():
                continue
            net = None
            if method != "kmeans":
                net, _, _ = paper.train(method, [paper.prepare(v, scale, usual, gaps) for v in raw.values()], seed)
                net = {k: v.cpu() for k, v in net.state_dict().items()}
            _save(path, {"weights": net, "usual": usual})
            print(f"{name}, run {seed}: trained, {time.time() - began:.0f} s", flush=True)


def train_ours(learn, held):
    """The networks of grid.py and the trees, exactly as in notebook 06, but with all open recordings."""
    box, names, began = grid.prepare(learn), list(learn.index), time.time()
    sizes = grid.usual_size([(box[n]["servers"], box[n]["disks"]) for n in names if learn.loc[n, "kind"] == "normal"])
    ready = grid.ready(box, sizes)
    for level in trust.LEVELS:
        for seed in SEEDS:
            path = grid.SAVED / f"{level}-{seed}-part{held}.pt"
            if path.exists():
                continue
            net = grid.learn(level, ready, names, grid.seed_of(level, held, seed))
            torch.save({"weights": net.state_dict(), "sizes": sizes, "options": {}}, path)
            print(f"level {level}, run {seed}: trained, {time.time() - began:.0f} s", flush=True)
    del ready
    for seed in SEEDS:
        path = _trained("trees", f"boosting-{seed}", held)
        if not path.exists():
            _save(path, {kind: boosting.train(box, names, kind, seed) for kind in ("servers", "disks")})
            print(f"trees, run {seed}: trained, {time.time() - began:.0f} s", flush=True)


# ---------------------------------------------------------------- write down the rules

def fingerprint(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n") if path.suffix == ".py" else path.read_bytes()).hexdigest()


def fingerprints(held="locked"):
    files = [ROOT / f"senior/{c}.py" for c in CODE] + [ROOT / "senior/split.csv"]
    files += sorted(grid.SAVED.glob(f"*-part{held}.pt")) + sorted((SAVED / held / "known").glob("*.pkl")) + sorted((SAVED / held / "trees").glob("*.pkl"))
    return {f.relative_to(ROOT).as_posix(): fingerprint(f) for f in files}


def write_rules():
    if RULES.exists():
        raise FileExistsError("The rules are already written down.")
    learn, test = split("locked")
    RULES.write_text(json.dumps({"written": f"{pd.Timestamp.now():%Y-%m-%d %H:%M:%S}", "learned from": len(learn), "locked": len(test),
                                 "promises": PROMISES, "fingerprints": fingerprints()}, indent=1))


# ---------------------------------------------------------------- test

def _known_scores(name, held, test):
    """The scores of one known method, in the same small form as paper.run."""
    path = paper.SAVED / f"final-{held}/{name}.pkl"
    if not path.exists():
        method, _, how = name[:-2].partition("-")
        scale, gaps = INPUTS[how]
        kept, net, result = pickle.loads(_trained("known", name, held).read_bytes()), None, {}
        if kept["weights"]:
            net = paper.NETWORK[method](171 * (1 + gaps)).to(paper.DEVICE)
            net.load_state_dict(kept["weights"])
            net.eval()
        for i in test.index:
            recording = load(i)
            x = paper.prepare(recording.values, scale, kept["usual"], gaps)
            result[i] = paper._shrink(recording, paper.kmeans_errors(x, int(name[-1])) if net is None else paper.errors(method, net, x))
        _save(path, result)
    return f"final-{held}/{name}"


def _tree_scores(seed, held, box):
    models, result = pickle.loads(_trained("trees", f"boosting-{seed}", held).read_bytes()), {}
    for name, b in box.items():
        answer = []
        for kind, model in models.items():
            x = boosting.rows(b[kind])
            answer.append(model.decision_function(x.reshape(-1, x.shape[2])).reshape(x.shape[:2]))
        result[name] = np.concatenate(answer).astype("float32")
    return result


def make_cards(who, seed, held, test, limits, grids):
    """As facts.all_cards, with every limit from the open recordings."""
    level = facts.INSPECTORS[who]
    run = f"{level}-{seed}" if level else "ours"
    changes = pd.DataFrame(json.loads((facts.SAVED / "normal_changes.json").read_text()))
    usual, when, extra = facts.customer_limits(changes, held), _open_when(run), {}
    normal = when[(when["failure"] == "normal") & (when["part"] != held)]["highest"]
    if level:
        leads = trust.kept("lead").query("level == @level and seed == @seed")
        extra = {"line": alarm_line(run, held), "far": facts.lead_limit(leads, held)}
    cards = []
    for name in test.index:
        values = load(name).values
        if level:
            extra["scores"] = grids[level, seed][name]
        highest = grids[level, seed][name].max() if level else evaluate.our_score(values, limits).max()
        cards.append(facts.make_card(name, values, facts.find(values, limits, who, **extra), usual, round(trust.rare(highest, normal))))
    return cards


def test_all(held, known=KNOWN, seeds=SEEDS, trees=True):
    """Score the tested part with everything. Saves one file of tables and one file of cards for each method."""
    learn, test = split(held)
    limits, folder = rule_limits(learn), SAVED / held
    folder.mkdir(parents=True, exist_ok=True)

    def keep(name, method):
        for original in (False, True):
            path = folder / f"{name}{'-original' if original else ''}.json"
            if path.exists() or (original and name.rstrip("123").rstrip("-") not in BOTH_LABELS):
                continue
            tables = evaluate.evaluate(test, method, {held: limits}, original)
            path.write_text(json.dumps([t.to_dict("list") for t in tables], default=lambda x: x.item()))
            if not original:
                when, where = tables
                print(name, *(f"{t:.3f}" for t in ((when["vus_pr"].mean() if len(when) else np.nan), where["right part"].mean())), flush=True)

    nets, grids = trust.networks(held), {}
    for i in test.index:
        for key, scores in trust.score_all(nets, load(i).values).items():
            grids.setdefault(key, {})[i] = scores
    _save(folder / "grids.pkl", grids)
    for simple in ("guessing", "baro", "ours"):
        keep(simple, simple)
    for (level, seed), result in grids.items():
        keep(f"{level}-{seed}", result)
    if trees:
        box = grid.prepare(test)
        for seed in SEEDS:
            keep(f"boosting-{seed}", _tree_scores(seed, held, box))
    for name in known:
        for seed in seeds:
            keep(f"{name}-{seed}", _known_scores(f"{name}-{seed}", held, test))
    for who, seed in [("rules", 1)] + [(w, s) for w in ("tickets", "exact") for s in SEEDS]:
        cards = make_cards(who, seed, held, test, limits, grids)
        (folder / f"cards-{who}-{seed}.json").write_text(json.dumps(cards, indent=1))
    print("cards saved", flush=True)


def ask_writer(held, name="SmolLM2-135M", way="blanks"):
    """The tiny model answers questions about the new cards."""
    from transformers import AutoModelForCausalLM, AutoTokenizer
    where = writer.SAVED / f"{name}-{way}-1"
    words = AutoTokenizer.from_pretrained(where, padding_side="left")
    model = AutoModelForCausalLM.from_pretrained(where, dtype=torch.float32).to(grid.DEVICE)
    jobs = writer.exam(cards("exact-1", held))
    texts = writer.write(words, model, [(j["card"], j["question"]) for j in jobs], way)
    rows = [{"id": j["card"]["id"], "ask": j["ask"], "question": j["question"], "text": t} for j, t in zip(jobs, texts)]
    (SAVED / held / "answers.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    print(f"tiny model: {np.mean([not writer.mistakes(r['text'], j['card'], j['ask']) for r, j in zip(rows, jobs)]):.1%} of {len(jobs)} answers pass", flush=True)


# ---------------------------------------------------------------- read the results

def tables(name, held="locked", original=False):
    """(when, where) of one run."""
    return [pd.DataFrame(t) for t in json.loads((SAVED / held / f"{name}{'-original' if original else ''}.json").read_text())]


def cards(name, held="locked"):
    return json.loads((SAVED / held / f"cards-{name}.json").read_text())


def alarms(name, held="locked"):
    """The counts of evaluate.caught, with the limit from the open recordings."""
    (when, _), line = tables(name, held), alarm_line(name, held)
    normal = when["failure"] == "normal"
    broken = when[~normal]
    return {"caught": sum(peak > line for peaks in broken["peaks"] for peak in peaks), "false_alarms": int((when["highest"] > line)[normal].sum()),
            "before": int((broken["before"] > line).sum()), "outside": int((broken["outside"] > line).sum())}


def rehearse(held="5"):
    """Pretend that open part 5 is the locked part. The old numbers must come back."""
    learn, test = split(held)
    test_all(held, known=[], trees=False)
    grids = pickle.loads((SAVED / held / "grids.pkl").read_bytes())
    worst = max(float(np.abs(grids[v, s][i] - grid.read(f"{v}-{s}")[i]).max()) for v, s in grids for i in test.index)
    print(f"largest difference of a score: {worst:.6f}")
    all_open, same = catalog().query("part != 'locked'"), []
    for name in ["ours"] + [f"{v}-{s}" for v, s in grids]:
        old = [t[t["part"] == held].reset_index(drop=True) for t in evaluate.kept(name, all_open, None)]
        new = tables(name, held)
        same.append(np.allclose(old[0]["vus_pr"], new[0]["vus_pr"], atol=1e-3, equal_nan=True) and list(old[1]["first"]) == list(new[1]["first"]))
    print(f"tables the same: {sum(same)} of {len(same)}")
    for name in ["rules-1"] + [f"{w}-{s}" for w in ("tickets", "exact") for s in SEEDS]:
        old = {c["id"]: c for c in facts.saved(name)}
        different = [c["id"] for c in cards(name, held) if c != old[c["id"]]]
        print(f"cards {name}: {len(test) - len(different)} of {len(test)} the same", different[:3])


def open_locked():
    if fingerprints() != json.loads(RULES.read_text())["fingerprints"]:
        raise RuntimeError("Something was changed after the rules were written down. The locked part stays closed.")
    SAVED.mkdir(parents=True, exist_ok=True)
    with (SAVED / "opened.txt").open("a") as diary:
        diary.write(f"{pd.Timestamp.now():%Y-%m-%d %H:%M:%S}\n")
    with data.opened():
        test_all("locked")
    ask_writer("locked")


if __name__ == "__main__":
    what = sys.argv[1]
    if what == "rehearse":
        rehearse()
    elif what == "train":
        everything, _ = split("locked")
        train_ours(everything, "locked")
        train_known(everything, "locked")
        write_rules()
        print("The rules are written down. Nothing may change now.", flush=True)
    elif what == "open":
        open_locked()
