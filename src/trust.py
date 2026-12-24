"""Three trust checks for every explanation. Notebook T1 uses this file.

1. Is the reason true?   Repair the blamed part. The alarm should stop. Repair another part: it should not.
2. How sure is it?       The card says "only 1 of 100 normal minutes looks like this". Is that right on new data?
3. Is it stable?         Add a little noise. The alarm and its reason should stay.
"""
from pathlib import Path

import numpy as np
import pandas as pd
import torch

from src import beats as B
from src import layers, models
from src import patients as P
from src.evaluate import join_alerts
from src.explain import BEAT_PARTS, top_moments

STRETCH = 72             # the blamed stretch of a heartbeat: 72 numbers = 0.2 s, a quarter of the window
NOISE = 0.05             # noise for check 3: 5% of the usual spread of the signal


# ---------------------------------------------------------------- the three measures

def removed(before, after, usual):
    """How much of the unusual part of the score is gone? 1 = all of it, 0 = nothing, below 0 = it got worse.

    Example: the usual score is 1, the alarm had 9, after the repair it is 3: (9 - 3) / (9 - 1) = 0.75.
    """
    return (np.asarray(before) - after) / (np.asarray(before) - usual)


def stated_share(score, normal_scores):
    """The number behind "how unusual is it": (1 + normal scores at least this high) / (1 + all normal scores)."""
    ordered = np.sort(np.asarray(normal_scores)[np.isfinite(normal_scores)])
    at_least = len(ordered) - np.searchsorted(ordered, score, side="left")
    return (1 + at_least) / (1 + len(ordered))


def real_share(new_normal, normal_scores, stated=0.01):
    """How many NEW normal examples get a stated share of 1% or less? If the number is right, about 1%."""
    new_normal = np.asarray(new_normal)[np.isfinite(new_normal)]
    return float((stated_share(new_normal, normal_scores) <= stated).mean())


# ---------------------------------------------------------------- points

LOOK = models.PAST + 1   # the minute of the alarm and the 127 minutes before it


class PointScorer:
    """Score single minutes from short pieces of the series, so we can change a piece and ask again."""

    def __init__(self, name, data, trained):
        value, fit = data["value"], (data["part"] == "fit") & data["real"]
        self.name, self.network = name, trained.get(name)
        if name == "L1":
            self.usual = layers.center_and_spread(value[fit])
        elif name == "L2":
            self.usual = layers.center_and_spread((value - layers.same_time(value))[fit].dropna())
        elif name in ("L4", "L5"):
            self.usual = layers.center_and_spread((value - models.predict(self.network, value))[fit].dropna())

    def features(self, pieces, same_time):
        """The five facts of layer 3, as in layers.make_features."""
        now = pieces[:, -1]
        return np.column_stack([now, now - pieces[:, -2], now - np.median(pieces[:, -11:-1], axis=1),
                                now - np.median(pieces[:, -61:-1], axis=1), now - same_time])

    @torch.no_grad()
    def __call__(self, pieces, same_time):
        """pieces: (n, 128) values, the last one is judged. same_time: the usual value at that time."""
        now = pieces[:, -1]
        if self.name == "L3":
            return -self.network.score_samples(self.features(pieces, same_time))
        if self.name == "L1":
            expected = 0
        elif self.name == "L2":
            expected = same_time
        else:
            past = torch.tensor(pieces[:, :-1], dtype=torch.float32, device=models.DEVICE) / self.network.spread
            x, middle = models._prepare(past)
            expected = (self.network(x) + middle).cpu().numpy() * self.network.spread
        center, spread = self.usual
        return np.abs((now - expected - center) / spread)


def point_alarms(name, data, trained, scores, limit, part="test"):
    """Every alarm of one layer: its strongest minute, the piece before it, and the last value before the alarm."""
    value, score = data["value"].to_numpy(), scores[name].where(data["part"] == part).to_numpy()
    marked = score > limit
    rows = [first + int(np.nanargmax(np.where(marked[first:last + 1], score[first:last + 1], np.nan)))
            for first, last in join_alerts(marked)]
    before = []                                          # the last minute that is not part of the alarm
    for row in rows:
        while marked[row]:
            row -= 1
        before.append(value[row])
    pieces = np.stack([value[row - LOOK + 1:row + 1] for row in rows]) if rows else np.empty((0, LOOK))
    return np.array(rows, int), pieces, np.array(before), layers.same_time(data["value"]).to_numpy()[rows]


def repair_minutes(scorer, pieces, before, same_time, limit, usual, draws=20, seed=0):
    """Check 1 for points. Blamed: the minute of the alarm. It gets the last value before the alarm.

    Compared with a random other minute, and with the rival: the most extreme of the 127 earlier minutes.
    They get the value of the minute before them.
    """
    generator, rows = np.random.default_rng(seed), np.arange(len(pieces))
    score = scorer(pieces, same_time)

    def repaired(places):
        new = pieces.copy()
        new[rows, places] = np.where(places == LOOK - 1, before, pieces[rows, places - 1])
        return scorer(new, same_time)

    past = np.abs(pieces - np.median(pieces, axis=1, keepdims=True))[:, 1:-1]
    results = {"blamed": [repaired(np.full(len(pieces), LOOK - 1))],
               "random": [repaired(generator.integers(1, LOOK - 1, len(pieces))) for _ in range(draws)],
               "rival": [repaired(1 + past.argmax(axis=1))]}
    return outcome(results, score, limit, usual)


def outcome(results, score, limit, usual):
    """Average over the draws. stops = the alarm is gone, removed = how much of the score is gone."""
    out = {}
    for name, after in results.items():
        out[f"{name}: stops"] = np.mean([a <= limit for a in after], axis=0)
        out[f"{name}: removed"] = np.mean([removed(score, a, usual) for a in after], axis=0)
    return pd.DataFrame(out)


def repair_facts(forest, facts, normal_facts, limit, usual, draws=50, seed=0):
    """Check 1 for the named fact of layer 3 ("Most unusual: the jump").

    The fact was chosen by setting it to its MIDDLE usual value. To be fair we test it with something
    else: the values of random normal minutes. random = one of the other four facts, rival = the best of them.
    """
    generator = np.random.default_rng(seed)
    score = -forest.score_samples(facts)
    middle = np.median(normal_facts, axis=0)

    def change(column, values):
        new = facts.copy()
        new[:, column] = values
        return -forest.score_samples(new)

    fall = np.column_stack([score - change(c, middle[c]) for c in range(facts.shape[1])])
    blamed = fall.argmax(axis=1)
    after = np.stack([[change(c, normal_facts[generator.integers(0, len(normal_facts), len(facts)), c])
                       for c in range(facts.shape[1])] for _ in range(draws)])       # (draws, facts, alarms)
    rows, others = np.arange(len(facts)), np.arange(facts.shape[1])[:, None] != blamed
    gone, less = after <= limit, removed(score, after, usual)
    out = {}
    for word, table in [("stops", gone.mean(axis=0)), ("removed", less.mean(axis=0))]:
        out[f"blamed: {word}"] = table[blamed, rows]
        out[f"random: {word}"] = (table * others).sum(axis=0) / others.sum(axis=0)
        out[f"rival: {word}"] = np.where(others, table, -np.inf).max(axis=0)
    return pd.DataFrame(out), blamed


def noise_minutes(scorer, pieces, same_time, limit, spread, repeats=20, seed=0, middle=None):
    """Check 3 for points: does the alarm stay, and does layer 3 name the same fact?"""
    generator = np.random.default_rng(seed)

    def named(p):
        facts, forest = scorer.features(p, same_time), scorer.network
        score, falls = -forest.score_samples(facts), []
        for column in range(facts.shape[1]):
            new = facts.copy()
            new[:, column] = middle[column]
            falls.append(score + forest.score_samples(new))
        return np.argmax(falls, axis=0)

    first = named(pieces) if scorer.name == "L3" else None
    stays, same = [], []
    for _ in range(repeats):
        noisy = pieces + generator.normal(0, NOISE * spread, pieces.shape)
        stays.append(scorer(noisy, same_time) > limit)
        if first is not None:
            same.append(named(noisy) == first)
    return pd.DataFrame({"alarm stays": np.mean(stays, axis=0),
                         "same reason": np.mean(same, axis=0) if same else np.nan})


# ---------------------------------------------------------------- heartbeats

class BeatScorer:
    """Score heartbeats that we have changed, and find the stretch that a layer blames."""

    def __init__(self, name, beats, shapes, trained):
        self.name, self.trained, self.normal = name, trained, shapes[B.is_learn(beats)]

    def closest(self, shapes):
        """The most similar normal beat that the layers learned from."""
        a, b = B.same_scale(shapes), B.same_scale(self.normal)
        squared = (a ** 2).sum(1)[:, None] + (b ** 2).sum(1)[None] - 2 * a @ b.T
        return squared.argmin(axis=1), np.sqrt(np.maximum(squared.min(axis=1), 0))

    def __call__(self, shapes):
        shapes = shapes - np.median(shapes, axis=1, keepdims=True)
        if self.name == "L2":
            return self.closest(shapes)[1]
        if self.name == "L3":
            return B.layer3(self.trained["L3"], shapes)
        return models.rebuild_error(self.trained[self.name], shapes)

    def blamed(self, shapes):
        """(first, length) of the blamed stretch of every beat: where the red area of the picture is largest."""
        if self.name == "L2":
            gap = B.same_scale(shapes) - B.same_scale(self.normal[self.closest(shapes)[0]])
        elif self.name == "L3":
            pca, _ = self.trained["L3"]
            gap = shapes - pca.inverse_transform(pca.transform(shapes))
            parts = np.array(list(BEAT_PARTS.values()))      # layer 3 names one of three parts
            top = np.stack([(gap[:, a:b] ** 2).sum(1) for a, b in parts]).argmax(axis=0)
            return parts[top, 0], parts[top, 1] - parts[top, 0]
        else:
            gap = shapes - models.rebuild(self.trained[self.name], shapes)
        total = np.cumsum(np.pad(gap ** 2, ((0, 0), (1, 0))), axis=1)
        return (total[:, STRETCH:] - total[:, :-STRETCH]).argmax(axis=1), np.full(len(shapes), STRETCH)


def replace_stretch(shapes, normal, first, length):
    """Put the values of a normal beat into one stretch of every beat."""
    place = np.arange(shapes.shape[1])
    inside = (place >= first[:, None]) & (place < (first + length)[:, None])
    return np.where(inside, normal, shapes)


def repair_beats(scorer, shapes, limit, usual, draws=20, seed=0):
    """Check 1 for layers 2 to 5: put the closest normal beat into the blamed stretch, or into a random one.

    rival = the stretch of the same size that is farthest away from the blamed one.
    """
    generator = np.random.default_rng(seed)
    first, length = scorer.blamed(shapes)
    normal, room = scorer.normal[scorer.closest(shapes)[0]], shapes.shape[1] - length
    results = {"blamed": [scorer(replace_stretch(shapes, normal, first, length))],
               "random": [scorer(replace_stretch(shapes, normal, generator.integers(0, room + 1), length))
                          for _ in range(draws)],
               "rival": [scorer(replace_stretch(shapes, normal, np.where(first > room / 2, 0, room), length))]}
    return outcome(results, scorer(shapes), limit, usual)


def repair_beat_facts(parts, limit, usual):
    """Check 1 for layer 1: set the blamed fact (height, spread or interval) back to usual, or another one."""
    values = parts.to_numpy()
    score, blamed = values.max(axis=1), values.argmax(axis=1)
    after = np.stack([np.where(np.arange(values.shape[1]) == c, 0, values).max(axis=1)
                      for c in range(values.shape[1])], axis=1)          # 0 = exactly the usual value
    rows = np.arange(len(values))
    others = [after[rows, (blamed + step) % 3] for step in (1, 2)]
    return outcome({"blamed": [after[rows, blamed]], "random": others, "rival": [np.minimum(*others)]},
                   score, limit, usual)


def noise_beats(scorer, shapes, limit, spread, repeats=20, seed=0):
    """Check 3 for layers 2 to 5. Same reason = the new blamed stretch shares at least half of the old one."""
    generator, (first, length) = np.random.default_rng(seed), scorer.blamed(shapes)
    stays, same = [], []
    for _ in range(repeats):
        noisy = shapes + generator.normal(0, NOISE * spread, shapes.shape)
        stays.append(scorer(noisy) > limit)
        new_first, new_length = scorer.blamed(noisy - np.median(noisy, axis=1, keepdims=True))
        shared = np.minimum(first + length, new_first + new_length) - np.maximum(first, new_first)
        same.append(shared >= length / 2)
    return pd.DataFrame({"alarm stays": np.mean(stays, axis=0), "same reason": np.mean(same, axis=0)})


def noise_beat_facts(beats, shapes, rows, limit, spread, repeats=20, seed=0):
    """Check 3 for layer 1. The noise changes height and spread; the beat positions stay as they are."""
    generator, learn = np.random.default_rng(seed), B.is_learn(beats)
    first = B.layer1_parts(B.make_facts(beats, shapes), learn).to_numpy()[rows].argmax(axis=1)
    stays, same = [], []
    for _ in range(repeats):
        noisy = shapes.copy()
        noisy[rows] += generator.normal(0, NOISE * spread, (len(rows), shapes.shape[1]))
        parts = B.layer1_parts(B.make_facts(beats, noisy), learn).to_numpy()[rows]
        stays.append(parts.max(axis=1) > limit)
        same.append(parts.argmax(axis=1) == first)
    return pd.DataFrame({"alarm stays": np.mean(stays, axis=0), "same reason": np.mean(same, axis=0)})


# ---------------------------------------------------------------- SEA-Net

LEFT, RIGHT = 45, 63     # one beat: 0.25 s before and 0.35 s after its spike (180 numbers = 1 s)


def usual_beat(signal, beats):
    """The middle (median) normal beat of this person, from the first 40% of the record."""
    places = beats.loc[~beats["abnormal"] & ~beats["unclear"], "sample"].to_numpy() // 2
    places = places[(places >= LEFT) & (places < 0.4 * len(signal))]
    return np.median([signal[p - LEFT:p + RIGHT] - np.median(signal[p - LEFT:p + RIGHT]) for p in places], axis=0)


def repair_one_beat(signal, places, row, normal):
    """Make one beat ordinary: the usual shape, in the middle between its two neighbours.

    places   the position of every beat. The neighbours are not changed.
    Returns the first position that changed and the new values.
    """
    first, last = places[row - 1] + RIGHT, places[row + 1] - LEFT
    if last - first < 2:                                 # the neighbours are too close: no room for a beat
        return first, signal[first:first]
    middle = (places[row - 1] + places[row + 1]) // 2
    where = np.arange(first, last) - (middle - LEFT)
    beat = np.interp(where, np.arange(len(normal)), normal)              # flat outside the beat
    # Add a straight line, so the new piece starts and ends exactly at the old values.
    line = np.linspace(signal[first] - beat[0], signal[last] - beat[-1], len(beat))
    return first, beat + line


def blamed_beats(starts, moments, beats):
    """The beat that owns most of the deciding moments of each window (as in explain_window)."""
    out = []
    for start, scores in zip(starts, moments):
        rows = P.nearest_beat(beats, start + np.flatnonzero(top_moments(scores)) / P.RATE)
        out.append(np.bincount(rows).argmax())
    return np.array(out, int)


def repair_windows(model, signal, beats, starts, limit, usual):
    """Check 1 for SEA-Net: repair the blamed beat of a window, or each of the other beats.

    random = average over the other beats, rival = the best of them.
    abnormal = how many abnormal beats the window has. With exactly one, one repair can be enough.
    strange_shape = at least one of them comes from the lower heart (V, E, F) and looks different.
    """
    score, moments = P.judge(model, signal, starts)
    blamed, places = blamed_beats(starts, moments, beats), beats["sample"].to_numpy() // 2
    seconds, normal = beats["second"].to_numpy(), usual_beat(signal, beats)
    pieces, owner, is_blamed, rows = [], [], [], []
    for i, start in enumerate(starts):
        inside = np.flatnonzero((seconds >= start) & (seconds < start + P.SECONDS))
        inside = np.union1d(inside, [blamed[i]])
        inside = inside[(inside > 0) & (inside < len(places) - 1)]
        begin = int(round(start * P.RATE))
        for row in inside:
            first, new = repair_one_beat(signal, places, row, normal)
            piece = signal[begin:begin + P.LENGTH].copy()
            a, b = max(first, begin), min(first + len(new), begin + P.LENGTH)
            if b > a:
                piece[a - begin:b - begin] = new[a - first:b - first]
            pieces.append(piece), owner.append(i), is_blamed.append(row == blamed[i]), rows.append(row)
    if not pieces:
        return pd.DataFrame()
    x = P.same_size(torch.tensor(np.array(pieces), dtype=torch.float32, device=P.DEVICE))[:, None]
    with torch.no_grad():
        after = torch.cat([model(part)[0][:, 0] for part in x.split(256)]).cpu().numpy()
    table = pd.DataFrame({"window": owner, "blamed": is_blamed, "after": after})
    table["stops"], table["removed"] = after <= limit, removed(score[owner], after, usual)
    out = {}
    for word in ["stops", "removed"]:
        out[f"blamed: {word}"] = table[table["blamed"]].groupby("window")[word].mean()
        others = table[~table["blamed"]].groupby("window")[word]
        out[f"random: {word}"], out[f"rival: {word}"] = others.mean(), others.max()
    bad = beats["abnormal"].to_numpy()
    out = pd.DataFrame(out).astype(float).dropna()       # a window needs at least one other beat
    types = [beats["type"][(seconds >= s) & (seconds < s + P.SECONDS) & bad] for s in np.asarray(starts)[out.index]]
    return out.assign(start=np.asarray(starts)[out.index], abnormal=[len(t) for t in types],
                      strange_shape=[t.isin(["V", "E", "F"]).any() for t in types])


def noise_windows(model, signal, beats, starts, limit, repeats=10, seed=0):
    """Check 3 for SEA-Net: does the alarm stay, and does it still blame the same beat?"""
    generator = np.random.default_rng(seed)
    first, spread = blamed_beats(starts, P.judge(model, signal, starts)[1], beats), signal.std()
    stays, same = [], []
    for _ in range(repeats):
        score, moments = P.judge(model, signal + generator.normal(0, NOISE * spread, len(signal)), starts)
        stays.append(score > limit)
        same.append(blamed_beats(starts, moments, beats) == first)
    return pd.DataFrame({"alarm stays": np.mean(stays, axis=0), "same reason": np.mean(same, axis=0)})


# ---------------------------------------------------------------- run all checks

def check_points(kind, data, seed):
    """All three checks for the five point layers on one series (test file). One row per layer."""
    from src import cascade                              # here, because cascade loads the same modules
    trained = cascade.load_layers(kind, data, seed)
    scores, limits = cascade.run_alone(data, trained)
    normal = (data["label"] == 0) & data["real"]
    old, new, learn = normal & (data["part"] == "limit"), normal & (data["part"] == "test"), normal & (data["part"] == "fit")
    facts = layers.make_features(data["value"])
    learn_facts = facts[learn].dropna().to_numpy()
    spread = layers.center_and_spread(data["value"][learn])[1]
    rows = []
    for name in cascade.NAMES:
        scorer, usual = PointScorer(name, data, trained), scores[name][old].median()
        where, pieces, before, same_time = point_alarms(name, data, trained, scores, limits[name])
        info = {"data": kind, "layer": name, "seed": seed, "alarms": len(where)}
        noise = noise_minutes(scorer, pieces, same_time, limits[name], spread, middle=np.median(learn_facts, axis=0))
        shares = {f"real share at {s:.0%}": real_share(scores[name][new], scores[name][old], s) for s in (0.01, 0.05)}
        rows.append({**info, "part": "the minute", **shares, **noise.mean(),
                     **repair_minutes(scorer, pieces, before, same_time, limits[name], usual).mean()})
        if name == "L3":
            table, _ = repair_facts(trained["L3"], facts.to_numpy()[where], learn_facts, limits[name], usual)
            rows.append({**info, "part": "the named fact", **table.mean()})
    return pd.DataFrame(rows)


def check_beats(kind, beats, shapes, seed):
    """All three checks for the five heartbeat layers on one record (last 40%). One row per layer."""
    scores, limits = B.run_alone(beats, shapes, trained := B.load_layers(kind, beats, shapes, seed))
    part, normal, learn = beats["part"].to_numpy(), ~beats["abnormal"].to_numpy(), B.is_learn(beats)
    old, new, spread = normal & (part == "limit"), normal & (part == "test"), shapes[learn].std()
    rows = []
    for name in B.NAMES:
        score = scores[name].to_numpy()
        where, usual = np.flatnonzero((part == "test") & (score > limits[name])), np.median(score[old])
        if name == "L1":
            facts = B.layer1_parts(B.make_facts(beats, shapes), learn).loc[where]
            table = repair_beat_facts(facts, limits[name], usual)
            noise = noise_beat_facts(beats, shapes, where, limits[name], spread)
        else:
            scorer = BeatScorer(name, beats, shapes, trained)
            table = repair_beats(scorer, shapes[where], limits[name], usual)
            noise = noise_beats(scorer, shapes[where], limits[name], spread)
        shares = {f"real share at {s:.0%}": real_share(score[new], score[old], s) for s in (0.01, 0.05)}
        rows.append({"data": kind, "layer": name, "seed": seed, "alarms": len(where),
                     "part": "the named fact" if name == "L1" else "the red stretch",
                     **shares, **noise.mean(), **table.mean()})
    return pd.DataFrame(rows)


def load_or_run(name, run, folder="results"):
    """Read results/trust_<name>.csv when it exists. Otherwise run the check and save it."""
    path = Path(folder) / f"trust_{name}.csv"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        run().round(4).to_csv(path, index=False)
    return pd.read_csv(path)


def late_start(record):
    """Second where the last 40% of a record begins, as in S5."""
    beats, _ = P.get_layers(record)
    return beats.loc[beats["part"] == "test", "second"].iloc[0]


def check_seanet(model, choose, test):
    """All three checks for one trained SEA-Net. choose, test: {record: (raw, signal, beats)}.

    Returns the repairs (one row per alarm), the noise results, one confidence row per patient, and
    the blamed beat of every alarm.
    """
    from src.evaluate import choose_beat_limit
    parts = []
    for record, (_, signal, beats) in choose.items():    # limit and normal scores: the six patients of S5
        table, _ = P.judge_patient(model, signal, beats)
        parts.append(table[table["start"] >= late_start(record)])
    chosen = pd.concat(parts)
    limit, old = choose_beat_limit(chosen["score"], chosen["abnormal"]), chosen.loc[~chosen["abnormal"], "score"]

    repairs, noises, people, blames = [], [], [], []
    for record, (_, signal, beats) in test.items():
        table, _ = P.judge_patient(model, signal, beats)
        late, normal = table["start"] >= late_start(record), ~table["abnormal"]
        new, own = table.loc[late & normal, "score"], table.loc[normal & (table["start"] < 0.4 * len(signal) / P.RATE), "score"]
        people.append({"record": record, "new normal windows": len(new), "own normal windows": len(own),
                       "compared with other people": real_share(new, old, 0.05),
                       "compared with own past": real_share(new, own, 0.05),
                       "other people at 1%": real_share(new, old, 0.01)} if len(new) else {"record": record})
        starts = table.loc[table["score"] > limit, "start"].to_numpy()
        if len(starts):
            repairs.append(repair_windows(model, signal, beats, starts, limit, old.median()).assign(record=record))
            noises.append(noise_windows(model, signal, beats, starts, limit).assign(record=record))
            blamed = blamed_beats(starts, P.judge(model, signal, starts)[1], beats)
            blames.append(pd.DataFrame({"record": record, "start": starts, "beat": blamed}))
    return pd.concat(repairs, ignore_index=True), pd.concat(noises, ignore_index=True), pd.DataFrame(people), pd.concat(blames), limit
