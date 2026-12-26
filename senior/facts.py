"""From scores to facts: one card for each recording, and a report in plain words.

No label is used here. A card says
    where and when     every broken part with its start and end
    what               disk disconnected, server cut off, program stopped, slow network
    pattern            one part, several at once, several at different times, or slowly worse
    severity           a fixed table of the benchmark
    customers          did downloads fall more than they do on a normal day?
    how sure           sure, probably, please check (notebook 07)

Three inspectors:
    rules     only the simple rules of peers.py
    tickets   silence, then network B+ says when and the rules say where. No exact labels needed
    exact     silence, then network C says when and where

    python -m senior.facts          saves the cards of all open recordings
"""
import json

import numpy as np
import pandas as pd

from senior import evaluate, grid, peers, trust
from senior.data import DISKS, SERVERS, catalog, failures, load, part_name

SAVED = grid.SAVED / "facts"
PARTS = grid.PARTS
INSPECTORS = {"rules": None, "tickets": "B+", "exact": "C"}
LESS_WRITING = 0.95          # a server that writes 5% less than its twins, compared with its usual level, lost a program
SAME_START = 5               # minutes: starts this close together count as "at once"
SHORTEST = 2                 # minutes above the limit. One single minute is not a problem yet
LENGTHS = (5, 20, 60, 180)   # minutes: normal changes are measured for these lengths

KINDS = {"disk": "disk disconnected", "cut": "server cut off", "program": "program stopped", "slow": "slow network"}
TYPES = {"disk": "disk", "cut": "server", "program": "program", "slow": "server"}
SEVERITY = {("disk", "Single"): "Low", ("disk", "Simultaneous"): "Medium", ("disk", "Asynchronous"): "High",
            ("program", "Single"): "Low", ("program", "Simultaneous"): "Medium", ("program", "Asynchronous"): "High",
            ("server", "Single"): "Low", ("server", "Asynchronous"): "Medium", ("server", "Degradation"): "High",
            # not in the benchmark. We take the level of the closest case
            ("server", "Simultaneous"): "Medium"}
FIRST_CHECK = {"disk": "Check the cable and the health of the disk, and whether its monitoring still runs.",
               "cut": "Check the power, the network cable and the switch port of the server.",
               "program": "Check which storage programs run on the server and restart the missing ones.",
               "slow": "Check the network of the server for delay and lost packets."}


def minutes(first, last):
    return round((last - first).total_seconds() / 60) + 1


# ---------------------------------------------------------------- what kind of failure

def _usual(values, start, hours=3):
    """The minutes before a problem: up to 3 hours, but not the last 3 minutes."""
    return (values.index < start - pd.Timedelta("3min")) & (values.index >= start - pd.Timedelta(hours=hours))


def _middle(x):
    x = x[~np.isnan(x)]
    return float(np.median(x)) if len(x) else np.nan


def writing(values, part, start, end):
    """How much a server writes to its disks against its twins, divided by the usual ratio. 0.7 = 30% less."""
    def log(server):
        return np.log(values[[f"{server}-{d}-disk_write_bytes" for d in DISKS]].astype(float) + peers.SMALL_WRITE).mean(axis=1)

    ratio = (log(part) - pd.concat([log(s) for s in SERVERS if s != part], axis=1).mean(axis=1)).to_numpy()
    now = (values.index >= start) & (values.index <= end)
    return float(np.exp(np.nan_to_num(_middle(ratio[now]) - _middle(ratio[_usual(values, start)]))))


def slowness(values, start, end):
    """The response time of the middle server, divided by its usual value. 3.0 = three times as long."""
    middle = np.log(peers.response_times(values).astype(float) + 0.05).median(axis=1).to_numpy()
    now = (values.index >= start) & (values.index <= end)
    return float(np.exp(np.nan_to_num(_middle(middle[now]) - _middle(middle[_usual(values, start)]))))


def kind_of(values, quiet, part, start, end):
    """The kind of failure and the number that proves it."""
    if "-" in part:
        return "disk", None
    if quiet[part][start:end].mean() > 0.3:
        return "cut", None
    wrote = writing(values, part, start, end)
    return ("program", wrote) if wrote < LESS_WRITING else ("slow", slowness(values, start, end))


# ---------------------------------------------------------------- the list of problems

def silent_parts(quiet):
    """Rule 1: a part does not report, but its neighbours do. No network is needed for this."""
    time, result = quiet.index, []
    for part in PARTS:
        long_enough = np.zeros(len(time), bool)
        for first, last in peers.blocks(quiet[part], peers.SILENT_READINGS):
            long_enough[first:last + 1] = True
        result += [{"part": part, "start": time[a], "end": time[b], "sure": "sure"} for a, b in peers.joined(long_enough, time)]
    return result


def _near(start, end, problems):
    wait = pd.Timedelta(peers.WINDOW)
    return any(start <= p["end"] + wait and end >= p["start"] - wait for p in problems)


def _word(signs):
    return {2: "sure", 1: "probably"}.get(signs, "please check")


def find(values, limits, who="rules", scores=None, line=None, far=None):
    """All problems of one recording: part, start, end, kind, proof, sure.

    scores: the grid of the network. line: its limit for an alarm. far: a lead of this size is clear (notebook 07).
    """
    quiet, time = peers.silence(values), values.index
    if who == "rules":
        problems = [{"part": r.part, "start": r.start, "end": r.end, "sure": "sure" if r.rule == "silence" else "probably"}
                    for r in peers.inspect(values, limits).itertuples()]
    else:
        problems = silent_parts(quiet)
        known, alarm = list(problems), {}
        lines = {"all": scores.max(0)} if who == "tickets" else {s: scores[PARTS.index(s)] for s in SERVERS}
        for name, score in lines.items():
            for a, b in peers.joined(score > line, time):
                if (score[a:b + 1] > line).sum() >= SHORTEST and not _near(time[a], time[b], known):
                    alarm.setdefault((a, b), []).append(name)
        for (a, b), names in alarm.items():
            order = peers.rank_parts(values, time[a], time[b], limits)
            if who == "tickets":                    # the first part of the rules, and every other server beyond a limit
                names = [order["part"][0]] + [r.part for r in order[1:].itertuples() if r.score >= 1 and r.part in SERVERS]
            strength = evaluate.highest(scores[:, a:b + 1])
            for part in names:
                rest = [i for i, p in enumerate(PARTS) if p not in names]
                lead = strength[PARTS.index(part)] - strength[rest].max()
                problems.append({"part": part, "start": time[a], "end": time[b],
                                 "sure": _word(int(lead >= far) + int(order["part"][0] == part))})
    for p in problems:
        p["kind"], p["proof"] = kind_of(values, quiet, p["part"], p["start"], p["end"])
    return sorted(problems, key=lambda p: (p["start"], p["part"]))


def pattern_of(problems):
    """The words of the benchmark: Single, Simultaneous, Asynchronous or Degradation."""
    if not problems:
        return "None"
    if all(p["kind"] == "slow" for p in problems):
        return "Degradation"
    if len(problems) == 1:
        return "Single"
    starts = [p["start"] for p in problems]
    return "Simultaneous" if max(starts) - min(starts) <= pd.Timedelta(minutes=SAME_START) else "Asynchronous"


def type_of(problems):
    """disk, server or program. If there are several, the most frequent one."""
    kinds = [TYPES[p["kind"]] for p in problems]
    return max(sorted(set(kinds)), key=kinds.count) if kinds else "normal"


# ---------------------------------------------------------------- what do the customers feel?

def periods(problems):
    """Problems that overlap become one period."""
    result = []
    for p in sorted(problems, key=lambda p: p["start"]):
        if result and p["start"] <= result[-1][1]:
            result[-1] = (result[-1][0], max(result[-1][1], p["end"]))
        else:
            result.append((p["start"], p["end"]))
    return result


def customers(values, start, end, others=()):
    """Downloads during a problem against the healthy minutes of the 3 hours before. None: not enough readings."""
    healthy = _usual(values, start)
    for a, b in others:
        healthy &= ~((values.index >= a) & (values.index <= b + pd.Timedelta(peers.WINDOW)))
    table = values[["s3_throughput_out_bytes", "s3_errors_5xx"]]
    now, before = table[start:end], table[healthy]
    if now["s3_throughput_out_bytes"].notna().mean() < 0.5 or before["s3_throughput_out_bytes"].notna().sum() < 30:
        return None
    return {"downloads": float(now["s3_throughput_out_bytes"].mean() / before["s3_throughput_out_bytes"].mean() - 1),
            "errors": float(np.nan_to_num(now["s3_errors_5xx"].max() - before["s3_errors_5xx"].max()))}


def normal_changes(table, tries=6, seed=7):
    """How much downloads change in random pieces of normal recordings, when nothing is broken."""
    rng, rows = np.random.default_rng(seed), []
    for name, info in table[table["kind"] == "normal"].iterrows():
        values = load(name).values
        for length in LENGTHS:
            for _ in range(tries):
                start = values.index[int(rng.integers(200, len(values) - length - 5))]
                change = customers(values, start, start + pd.Timedelta(minutes=length - 1))
                if change:
                    rows.append({"id": name, "part": info["part"], "length": length, **change})
    return pd.DataFrame(rows)


def customer_limits(changes, fold, allowed=0.05):
    """For each length: 95% of the normal pieces from the OTHER parts of the data fall less, and have fewer errors."""
    others = changes[changes["part"] != fold].groupby("length")
    return {n: {"downloads": float(g["downloads"].quantile(allowed)), "errors": float(max(0, g["errors"].quantile(1 - allowed)))}
            for n, g in others}


def impact(values, problems, usual):
    """The strongest effect on customers. `clear` is True only if it is bigger than normal ups and downs."""
    found, all_periods = [], periods(problems)
    for start, end in all_periods:
        change = customers(values, start, end, [p for p in all_periods if p[0] < start])
        if change:
            limit = usual[min(LENGTHS, key=lambda n: abs(np.log(n / minutes(start, end))))]
            found.append({"start": start, "downloads": change["downloads"], "clear": change["downloads"] < limit["downloads"],
                          "errors": change["errors"] > limit["errors"]})
    if not found:
        return {"measured": False}
    worst = min(found, key=lambda f: (not f["clear"], f["downloads"]))
    return {"measured": True, "start": worst["start"], "downloads": worst["downloads"], "clear": bool(worst["clear"]),
            "errors": any(f["errors"] for f in found)}


# ---------------------------------------------------------------- the card

def make_card(name, values, problems, usual, rare=None):
    """All facts of one recording. Only text and numbers, so it can be saved and given to a language model."""
    kind, pattern = type_of(problems), pattern_of(problems)
    card = {"id": name, "type": kind, "pattern": pattern, "severity": SEVERITY.get((kind, pattern), "High") if problems else "None",
            "day": str(values.index[0].date()), "rare": rare,
            "problems": [{**{k: p[k] for k in ("part", "kind", "sure")}, "start": f"{p['start']:%Y-%m-%d %H:%M}",
                          "end": f"{p['end']:%Y-%m-%d %H:%M}", "minutes": minutes(p["start"], p["end"]),
                          "proof": None if p["proof"] is None else round(p["proof"], 2),
                          "until the end": bool(p["end"] >= values.index[-1] - pd.Timedelta("2min"))} for p in problems]}
    if problems:
        effect = impact(values, problems, usual)
        if effect["measured"]:
            effect |= {"start": f"{effect['start']:%Y-%m-%d %H:%M}", "downloads": round(effect["downloads"], 2)}
        card["customers"] = effect
    return card


# ---------------------------------------------------------------- the report: a template

def clock(moment, day):
    """10:05, or "02:10 the next day"."""
    moment = pd.Timestamp(moment)
    days = (moment.normalize() - pd.Timestamp(day)).days
    return f"{moment:%H:%M}" + (" the next day" if days == 1 else "")


def how_long(n):
    """35 -> 35 minutes, 90 -> 1 hour 30 minutes."""
    hours, rest = divmod(int(n), 60)
    words = [f"{hours} hour{'s' * (hours > 1)}"] * (hours > 0) + [f"{rest} minute{'s' * (rest != 1)}"] * (rest > 0)
    return " ".join(words)


def listed(words):
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


HAPPENED = {"disk": "stopped reporting", "cut": "was cut off", "program": "lost a storage program", "slow": "had a slow network"}


def why(problem):
    """The proof in one sentence."""
    if problem["kind"] == "disk":
        return "The disk sent no readings, but its server still did."
    if problem["kind"] == "cut":
        return "The server sent no readings, but the other servers did."
    if problem["kind"] == "program":
        return f"It wrote {1 - problem['proof']:.0%} less to its disks than usual, compared with the other servers."
    return (f"Answers inside the system took {problem['proof']:.1f} times as long as usual, "
            "and this server is the most suspicious one.")


def customers_text(card):
    effect = card["customers"]
    if not effect["measured"]:
        return "The effect on customers could not be measured, because readings are missing."
    text = (f"Downloads fell by {-effect['downloads']:.0%}. That is more than on a normal day." if effect["clear"]
            else "Downloads stayed in the normal range.")
    return text + (" Some requests of customers failed." if effect["errors"] else "")


def sentence(problem, day):
    """One problem: where, what, when, how long."""
    until = "until the end of the recording" if problem["until the end"] else f"to {clock(problem['end'], day)}"
    name = part_name(problem["part"])
    return f"{name[0].upper() + name[1:]} {HAPPENED[problem['kind']]} from {clock(problem['start'], day)} {until} ({how_long(problem['minutes'])})."


def template(card):
    """The report. Every word comes from the card."""
    problems, day = card["problems"], card["day"]
    if not problems:
        return "No problem found."
    lines = [f"Severity: {card['severity'].lower()}.", ""]
    lines += [f"{sentence(p, day)} {why(p)} How sure: {p['sure']}." for p in problems]
    lines += ["", f"Customers: {customers_text(card)}"]
    lines += [f"First check (a suggestion): {FIRST_CHECK[k]}" for k in dict.fromkeys(p["kind"] for p in problems)]
    return "\n".join(lines)


# ---------------------------------------------------------------- compare with the labels

def compare(card, recording):
    """Check one card against the true answer. One row per named part, one per true part, one for the recording."""
    truth, info = failures(recording), recording.info
    wait, close = pd.Timedelta("20min"), pd.Timedelta("3min")
    named, seen = [], set()
    for p in card["problems"]:
        start, end = pd.Timestamp(p["start"]), pd.Timestamp(p["end"])
        near = truth[[t.start <= end + close and t.end + wait >= start for t in truth.itertuples()]] if len(truth) else truth
        same = near[near["part"] == p["part"]]
        seen |= set(same.index)
        true_kind = {v: k for k, v in KINDS.items()}.get(peers.failure_name(info))
        row = {"id": card["id"], "kind": p["kind"], "sure": p["sure"], "right part": len(same) > 0,
               "something broken": len(near) > 0, "right kind": len(near) > 0 and p["kind"] == true_kind}
        if len(same):
            row |= {"start off": (start - same["start"].min()).total_seconds() / 60, "end off": (end - same["end"].max()).total_seconds() / 60}
        named.append(row)
    missed = [{"id": card["id"], "failure": peers.failure_name(info), "part": t.part, "named": i in seen} for i, t in zip(truth.index, truth.itertuples())]
    whole = {"id": card["id"], "failure": peers.failure_name(info), "true type": info["kind"], "type": card["type"],
             "true pattern": info["pattern"], "pattern": card["pattern"], "true severity": info["severity"], "severity": card["severity"]}
    return named, missed, whole


def saved(name):
    """The cards of one run, for example "exact-1"."""
    return json.loads((SAVED / f"{name}.json").read_text())


def lead_limit(leads, fold, goal=0.95):
    """The smallest lead above which 95% of the first parts are right, learned from the OTHER parts (as trust.clear_lead)."""
    others = leads[leads["part"] != fold].sort_values("lead", ascending=False)
    good = others["lead"][others["right"].expanding().mean() >= goal]
    return float(good.min()) if len(good) else np.inf


def all_cards(who, seed, table, limits, usual):
    """The cards of every recording, always by a network that did not learn from it."""
    level = INSPECTORS[who]
    if level:
        run = f"{level}-{seed}"
        grids, line = grid.read(run), trust.alarm_limits(run, table, limits)
        when, _ = evaluate.kept(run, table, limits)
        leads = trust.kept("lead").query("level == @level and seed == @seed")
        far = {f: lead_limit(leads, f) for f in table["part"].unique()}
    else:
        when, _ = evaluate.kept("ours", table, limits)
    when, cards = when.set_index("id"), []
    for name, info in table.iterrows():
        values, fold = load(name).values, info["part"]
        extra = {"scores": grids[name], "line": line[fold], "far": far[fold]} if level else {}
        normal = when[(when["failure"] == "normal") & (when["part"] != fold)]["highest"]
        cards.append(make_card(name, values, find(values, limits[fold], who, **extra), usual[fold],
                               round(trust.rare(when.loc[name, "highest"], normal))))
    return cards


if __name__ == "__main__":
    SAVED.mkdir(parents=True, exist_ok=True)
    open_part = catalog().query("part != 'locked'")
    our_limits, _ = peers.limits_for_each_part(open_part)
    changes = normal_changes(open_part)
    (SAVED / "normal_changes.json").write_text(json.dumps(changes.to_dict("list")))
    normal_day = {f: customer_limits(changes, f) for f in grid.FOLDS}
    for inspector, run_seed in [("rules", 1)] + [(w, s) for w in ("tickets", "exact") for s in trust.SEEDS]:
        result = all_cards(inspector, run_seed, open_part, our_limits, normal_day)
        (SAVED / f"{inspector}-{run_seed}.json").write_text(json.dumps(result, indent=1))
        print(f"{inspector}, run {run_seed}: {len(result)} cards, {sum(len(c['problems']) for c in result)} problems", flush=True)
