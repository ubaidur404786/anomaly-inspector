"""Is the reason true? Checks that need no new training.

    rename     call the servers and disks by other names. The answer must move with the names
    repair     replace the blamed part by a healthy twin. The alarm must stop.
               Replace a healthy part instead. The alarm must stay
    how sure   compare an alarm with normal recordings that the network did not see
    season     all failures are from spring, most normal recordings from summer. Does the network react to that?

    python -m senior.trust          (after python -m senior.grid and python -m senior.evaluate grid)
"""
import json

import numpy as np
import pandas as pd
import torch
from sklearn.linear_model import RidgeClassifier
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from senior import evaluate, grid, peers
from senior.data import DISKS, SERVERS, catalog, failures, load, sensors_of

SAVED = grid.SAVED / "trust"
LEVELS = ["A", "B", "B+", "C"]
SEEDS = (1, 2, 3)
PARTS = grid.PARTS
NEW_SERVER = dict(zip(SERVERS, SERVERS[1:] + SERVERS[:1]))         # server 1 is now called server 2, and so on
NEW_DISK = dict(zip(DISKS, DISKS[::-1]))


# ---------------------------------------------------------------- change a recording

def new_name(part):
    """The new name of a server or a disk."""
    server, _, disk = part.partition("-")
    return NEW_SERVER[server] + (f"-{NEW_DISK[disk]}" if disk else "")


def rename(values):
    """The same readings with other names on the servers and on the data disks."""
    def name(column):
        server, _, rest = column.partition("-")
        if server not in NEW_SERVER:
            return column
        disk = next((d for d in DISKS if rest.startswith(d + "-")), None)
        return f"{NEW_SERVER[server]}-{NEW_DISK[disk] + rest[len(disk):] if disk else rest}"

    return values.rename(columns=name)[values.columns]


def healthy_twin(values, part, broken, start, end):
    """The same part on another server that is not broken. If there are two, the one with fewer gaps."""
    server, _, disk = part.partition("-")
    twins = [t + (f"-{disk}" if disk else "") for t in SERVERS if t != server]
    twins = [t for t in twins if t not in broken and t.split("-")[0] not in broken]
    return min(twins, key=lambda t: values.loc[start:end, sensors_of(t, values.columns)].isna().mean().mean(), default=None)


def repair(values, part, twin, start, end):
    """From start to end, `part` moves exactly like its healthy twin, but around its own usual level.

    Usual level: the middle of all readings before the start. So a big disk stays a big disk.
    """
    result = values.copy()
    now = (values.index >= start) & (values.index <= end)
    before = values.index < start
    for column in sensors_of(part, values.columns):
        small = next((v for k, v in grid.SMALL.items() if column.endswith(k)), 1)
        own = np.log(values[column].clip(lower=0) + small)
        other = np.log(values[twin + column[len(part):]].clip(lower=0) + small)
        shift = np.nan_to_num(own[before].median() - other[before].median())
        result.loc[now, column] = (np.exp(other[now] + shift) - small).clip(lower=0).astype("float32")
    return result


# ---------------------------------------------------------------- the judges

def networks(fold):
    """All trained networks that did not learn from this part of the data: {(level, seed): (network, sizes)}."""
    result = {}
    for level in LEVELS:
        for seed in SEEDS:
            saved = torch.load(grid.SAVED / f"{level}-{seed}-part{fold}.pt", map_location=grid.DEVICE, weights_only=False)
            channels = [saved["sizes"][k].shape[1] for k in (0, 1)]
            net = grid.Grid(*channels, past_only=saved["options"].get("past_only", True)).to(grid.DEVICE)
            net.load_state_dict(saved["weights"])
            result[level, seed] = (net.eval(), saved["sizes"])
    return result


def score_all(nets, values):
    """One grid (15 parts, minutes) for each network."""
    servers, disks = grid.describe(values)
    box = {"x": {"servers": servers, "disks": disks, "truth": np.zeros((15, 1), "float32"), "happened": []}}
    return {key: grid.score(net, grid.ready(box, sizes)["x"]) for key, (net, sizes) in nets.items()}


def alarm_limits(name, table, limits, allowed=0.05):
    """For each part of the split: the limit that 5% of the normal recordings of the OTHER parts cross."""
    when, _ = evaluate.kept(name, table, limits)
    normal = when[when["failure"] == "normal"]
    return {p: float(normal.loc[normal["part"] != p, "highest"].quantile(1 - allowed)) for p in when["part"].unique()}


# ---------------------------------------------------------------- check 1 and 2

def check_reasons(table, limits):
    """Rename and repair for every failure event, for every network and for our rules. Two tables."""
    renamed, repaired = [], []
    line = {(level, seed): alarm_limits(f"{level}-{seed}", table, limits) for level in LEVELS for seed in SEEDS}
    line["ours", 0] = alarm_limits("ours", table, limits)
    broken_table = table[table["kind"] != "normal"]
    for fold in grid.FOLDS:
        nets = networks(fold)
        for number, (name, info) in enumerate(broken_table[broken_table["part"] == fold].iterrows()):
            recording = load(name)
            values, time = recording.values, recording.values.index
            other_names = rename(values)
            grids, moved = score_all(nets, values), score_all(nets, other_names)
            rules = limits[fold]
            for k, event in enumerate(peers.events(failures(recording))):
                start, end = event["start"], event["end"]
                during = slice(*time.slice_indexer(start, end).indices(len(time))[:2])
                near = evaluate._around(event)
                around = slice(*time.slice_indexer(near.start, near.stop).indices(len(time))[:2])
                row = {"id": name, "event": k, "failure": peers.failure_name(info), "part": fold, "broken": len(event["parts"])}

                def blamed(scores):
                    return PARTS[int(evaluate.highest(scores[:, during]).argmax())]

                first = {key: blamed(g) for key, g in grids.items()}
                first["ours", 0] = peers.rank_parts(values, start, end, rules)["part"][0]
                moves_to = {key: blamed(g) for key, g in moved.items()}
                moves_to["ours", 0] = peers.rank_parts(other_names, start, end, rules)["part"][0]
                order = [PARTS.index(new_name(p)) for p in PARTS]
                for key in first:
                    gap = float(np.abs(moved[key][order] - grids[key]).max()) if key in grids else 0.0
                    renamed.append({**row, "level": key[0], "seed": key[1], "moved": moves_to[key] == new_name(first[key]), "gap": gap})

                rng, cache = np.random.default_rng(int(name) + k), {}

                def describe(scores, key):
                    """The highest alarm around the failure, how many minutes it is above the limit, and the part."""
                    worst = (scores.max(0) if key[0] != "ours" else scores)[around]
                    loudest = PARTS[int(scores[:, around].max(1).argmax())] if key[0] != "ours" else None
                    return float(worst.max()), int((worst > line[key][fold]).sum()), loudest

                def after(parts, key):
                    """The same after the repair of these parts. None: no healthy twin."""
                    if parts not in cache:
                        changed = values
                        for p in parts:
                            twin = healthy_twin(values, p, event["parts"], start, end)
                            changed = None if twin is None or changed is None else repair(changed, p, twin, near.start, near.stop)
                        cache[parts] = None if changed is None else (score_all(nets, changed), evaluate.our_score(changed, rules))
                    if cache[parts] is None:
                        return None, None, None
                    grids_after, rules_after = cache[parts]
                    return describe(rules_after if key[0] == "ours" else grids_after[key], key)

                sick = {p for p in PARTS if p in event["parts"] or p.split("-")[0] in event["parts"]}
                shuffled = [PARTS[i] for i in rng.permutation(15)]
                for key, part in first.items():
                    # a healthy part of the same kind. Its twin must be healthy too
                    other = next((p for p in shuffled if p not in sick and p != part and ("-" in p) == ("-" in part)), None)
                    now = describe(evaluate.our_score(values, rules) if key[0] == "ours" else grids[key], key)
                    result = {**row, "level": key[0], "seed": key[1], "blamed": part, "right": part in event["parts"],
                              "limit": line[key][fold], "alarm": now[0], "minutes": now[1]}
                    for what, parts in [("blamed repaired", (part,)), ("other repaired", (other,) if other else None),
                                        ("all broken repaired", tuple(sorted(event["parts"])))]:
                        result[what], result[f"{what}, minutes"], result[f"{what}, loudest"] = after(parts, key) if parts else (None,) * 3
                    repaired.append(result)
            print(f"part {fold}: {number + 1} of {(broken_table['part'] == fold).sum()} recordings", flush=True)
    return pd.DataFrame(renamed), pd.DataFrame(repaired)


# ---------------------------------------------------------------- check 3: how sure

def rare(value, normal):
    """Out of 100 normal recordings, how many would reach this value? The recording itself counts too, so never 0."""
    normal = np.asarray(normal, float)
    return 100 * (1 + (normal >= value).sum()) / (1 + len(normal))


def lead(name, table):
    """For each event: how far is the first part ahead of the second?"""
    grids, rows = grid.read(name), []
    for recording_id in table.index[table["kind"] != "normal"]:
        recording = load(recording_id)
        time = recording.values.index
        for k, e in enumerate(peers.events(failures(recording))):
            during = slice(*time.slice_indexer(e["start"], e["end"]).indices(len(time))[:2])
            scores = evaluate.highest(grids[recording_id][:, during])
            order = np.argsort(-scores)
            rows.append({"id": recording_id, "event": k, "part": table.loc[recording_id, "part"], "first": PARTS[order[0]],
                         "right": PARTS[order[0]] in e["parts"], "lead": float(scores[order[0]] - scores[order[1]])})
    return pd.DataFrame(rows)


def clear_lead(leads, goal=0.95):
    """Is the lead of the first part big enough to trust it? Learned from the OTHER parts of the data.

    The limit is the smallest lead above which at least 95% of the first parts are right. `leads`: one run of `lead`.
    """
    result = pd.Series(False, leads.index)
    for fold in leads["part"].unique():
        others = leads[leads["part"] != fold].sort_values("lead", ascending=False)
        share = others["right"].expanding().mean()
        good = others["lead"][share >= goal]
        if len(good):
            result[leads["part"] == fold] = leads["lead"] >= good.min()
    return result


# ---------------------------------------------------------------- the season

def season_input(table, minutes=180):
    """The average input of the network in healthy minutes: minutes 60 to 60 + `minutes` of every recording.

    Failure recordings count only if nothing was broken until then. They give us many healthy hours from spring.
    """
    rows, info = [], []
    for name, r in table.iterrows():
        recording = load(name)
        found = failures(recording)
        time = recording.values.index
        healthy = int(time.searchsorted(found["start"].min())) if len(found) else len(time)
        if healthy < 60 + minutes + 5:
            continue
        servers, disks = grid.describe(recording.values.iloc[:60 + minutes])
        piece = [np.abs(x[:, :, 60:]).mean((0, 2)) for x in (servers, disks)]     # how strong each channel moves
        rows.append(np.concatenate(piece + [x[:, :, 60:].mean((0, 2)) for x in (servers, disks)]))
        info.append({"id": name, "spring": r["start"].month < 6, "day": str(r["start"].date()), "normal": r["kind"] == "normal"})
    return np.array(rows), pd.DataFrame(info)


def tell_season(x, info):
    """Can a simple model tell spring from summer? Days are never split. 0.5 = guessing, 1.0 = always right."""
    guess = np.zeros(len(x))
    for a, b in GroupKFold(5).split(x, groups=info["day"]):
        model = make_pipeline(StandardScaler(), RidgeClassifier(alpha=10.0))
        guess[b] = model.fit(x[a], info["spring"].iloc[a]).decision_function(x[b])
    return roc_auc_score(info["spring"], guess)


def healthy_scores(name, table, minutes=180):
    """The highest alarm of a network in the same healthy minutes as `season_input`."""
    grids, rows = grid.read(name), []
    for recording_id, r in table.iterrows():
        found = failures(load(recording_id))
        time = load(recording_id).values.index
        healthy = int(time.searchsorted(found["start"].min())) if len(found) else len(time)
        if healthy >= 60 + minutes + 5:
            rows.append({"id": recording_id, "spring": r["start"].month < 6, "part": r["part"],
                         "alarm": float(grids[recording_id][:, 60:60 + minutes].max())})
    return pd.DataFrame(rows)


def kept(name):
    return pd.DataFrame(json.loads((SAVED / f"{name}.json").read_text()))


if __name__ == "__main__":
    SAVED.mkdir(parents=True, exist_ok=True)
    open_part = catalog().query("part != 'locked'")
    our_limits, _ = peers.limits_for_each_part(open_part)

    def save(name, frame):
        (SAVED / f"{name}.json").write_text(json.dumps(frame.to_dict("list"), default=lambda v: v.item()))
        print(name, "saved", flush=True)

    if not (SAVED / "season.json").exists():
        x, about = season_input(open_part)
        np.save(SAVED / "season_input.npy", x)
        save("season", about)
    save("season_scores", pd.concat([healthy_scores(f"{v}-{s}", open_part).assign(level=v, seed=s) for v in LEVELS for s in SEEDS]))
    save("lead", pd.concat([lead(f"{v}-{s}", open_part).assign(level=v, seed=s) for v in LEVELS for s in SEEDS]))
    for kind, frame in zip(("rename", "repair"), check_reasons(open_part, our_limits)):
        save(kind, frame)
