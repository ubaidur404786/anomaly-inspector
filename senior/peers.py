"""The simple inspector: silence first, then the twins. No neural network and no failure labels.

Three rules:
1. silence   a disk or a server stops reporting while its neighbours still report  -> disconnected
2. writes    a server writes less to its disks than its twins                      -> a storage program stopped
3. response  the whole system answers slowly                                       -> slow network,
             and the slowest server against its twins gets the blame

The limits of rules 2 and 3 are learned from normal recordings only.
"""
import numpy as np
import pandas as pd

from senior.data import DISKS, SERVERS, failures, load, sensors_of

ACTIVITY = ["disk_read_bytes", "disk_write_bytes", "disk_io_time_seconds"]
DISK_PARTS = [f"{s}-{d}" for s in SERVERS for d in DISKS]
WINDOW = "20min"            # rules 2 and 3 look at the last 20 minutes
SILENT_READINGS = 3         # rule 1 needs three missing readings in a row
SMALL_WRITE = 10_000        # bytes per second; stops the ratio from exploding when a disk is almost idle
MEANING = {"silence": "disconnected", "writes": "storage program stopped", "response": "slow network"}


def blocks(condition, shortest=1):
    """The runs of True as (first row, last row)."""
    edges = np.flatnonzero(np.diff(np.r_[0, np.asarray(condition).astype(int), 0]))
    return [(a, b - 1) for a, b in zip(edges[::2], edges[1::2]) if b - a >= shortest]


def joined(condition, time, gap=WINDOW):
    """Like `blocks`, but runs with a short pause between them count as one problem."""
    result = []
    for first, last in blocks(condition):
        if result and time[first] - time[result[-1][1]] <= pd.Timedelta(gap):
            result[-1] = (result[-1][0], last)
        else:
            result.append((first, last))
    return result


# ---------------------------------------------------------------- the three signals

def silence(values):
    """True where a part does not report although its neighbours do. Columns: 3 servers and 12 disks.

    A server is silent if more than half of its sensors are missing while at least one twin still reports.
    A disk is silent if its activity sensors are missing while its own server still reports.
    """
    missing = values.isna()
    share = pd.DataFrame({s: missing[sensors_of(s, values.columns)].mean(axis=1) for s in SERVERS})
    quiet = share > 0.5
    result = {s: quiet[s] & ~quiet[[t for t in SERVERS if t != s]].all(axis=1) for s in SERVERS}
    for part in DISK_PARTS:
        result[part] = missing[[f"{part}-{k}" for k in ACTIVITY]].all(axis=1) & ~quiet[part.split("-")[0]]
    return pd.DataFrame(result)


def writes_against_twins(values, window=WINDOW):
    """How much a server writes compared with its twins: 1.0 = the same, 0.7 = 30% less.

    Every disk is compared with the same disk of each twin. A ratio is averaged as a logarithm,
    so that "half" and "double" cancel out.
    """
    log = {s: np.log(values[[f"{s}-{d}-disk_write_bytes" for d in DISKS]].to_numpy() + SMALL_WRITE) for s in SERVERS}
    result = {}
    for server in SERVERS:
        pairs = [pd.DataFrame(log[server] - log[t], values.index).mean(axis=1) for t in SERVERS if t != server]
        result[server] = sum(p.rolling(window, min_periods=10).mean() for p in pairs) / 2
    return np.exp(pd.DataFrame(result))


def response_times(values):
    """Milliseconds a server waits for answers from the other servers."""
    table = values[[f"{s}-latency_sent_milliseconds" for s in SERVERS]]
    return table.set_axis(SERVERS, axis=1)


def system_response(values, window=WINDOW):
    """The response time of the middle server, averaged over the window (as a logarithm)."""
    middle = np.log(response_times(values) + 0.05).median(axis=1)
    return np.exp(middle.rolling(window, min_periods=10).mean())


def slowness_all_day(values, window=WINDOW):
    """Response time against the nearest twin at every minute, divided by the usual ratio. 1.0 = as always."""
    log = np.log(response_times(values) + 0.05)
    result = {}
    for server in SERVERS:
        pairs = [log[server] - log[t] for t in SERVERS if t != server]
        pairs = [(p - p.median()).rolling(window, min_periods=10).mean() for p in pairs]
        result[server] = pairs[0].where(pairs[0].abs() < pairs[1].abs(), pairs[1])
    return np.exp(pd.DataFrame(result))


def slower_than_twins(values, start, end):
    """Response time against the nearest twin between start and end, divided by the usual ratio. 1.0 = as always.

    Only minutes in which both servers have a reading are compared.
    """
    log = np.log(response_times(values) + 0.05)
    result = {}
    for server in SERVERS:
        gaps = []
        for twin in [t for t in SERVERS if t != server]:
            pair = log[server] - log[twin]
            gaps.append(np.nan_to_num(pair[start:end].mean() - pair.drop(pair[start:end].index).median()))
        result[server] = min(gaps, key=abs)
    return np.exp(pd.Series(result))


def lost_answers(values, start, end):
    """Share of response readings a server lost between start and end, minus the share its nearest twin lost."""
    lost = response_times(values)[start:end].isna().mean()
    return pd.Series({s: max(0.0, min(lost[s] - lost[t] for t in SERVERS if t != s)) for s in SERVERS})


def network_suspicion(values, start, end, limits):
    """Slower than the twins (1.0 = at the limit), and losing answers: an answer that never came is the slowest one."""
    slow = np.log(slower_than_twins(values, start, end).clip(lower=1)) / np.log(limits["slower"])
    return slow + 10 * lost_answers(values, start, end)


# ---------------------------------------------------------------- limits from normal recordings

def extremes(values):
    """The most unusual moment of one recording for rules 2 and 3."""
    return {"writes": writes_against_twins(values).min().min(), "response": system_response(values).max(),
            "slower": slowness_all_day(values).max().max()}


def learn_limits(table, allowed=0.05):
    """Limits that at most about 5% of the normal recordings cross, for each rule. `table` comes from `extremes`."""
    return {"writes": table["writes"].quantile(allowed), "response": table["response"].quantile(1 - allowed),
            "slower": table["slower"].quantile(1 - allowed)}


# ---------------------------------------------------------------- step 1 and 2: detect, then blame

def inspect(values, limits):
    """All problems found in one recording: what, which part, from when to when.

    A silent part explains the other changes, so rules 2 and 3 are ignored near a silence.
    A stopped program explains a slow system in the same way.
    """
    time, found = values.index, []

    def add(rule, part, first, last, value):
        found.append({"part": part, "rule": rule, "start": time[first], "end": time[last], "value": value})

    def explained(first, last):
        near = pd.Timedelta(WINDOW)
        return any(time[first] <= f["end"] + near and time[last] >= f["start"] - near for f in earlier)

    earlier = []
    quiet = silence(values)
    for part in quiet:
        for first, last in blocks(quiet[part], SILENT_READINGS):
            add("silence", part, first, last, last - first + 1)

    earlier = list(found)
    writes = writes_against_twins(values)
    for part in SERVERS:
        for first, last in joined(writes[part] < limits["writes"], time):
            if not explained(first, last):
                add("writes", part, first, last, writes[part].iloc[first:last + 1].min())

    earlier = list(found)
    response = system_response(values)
    for first, last in joined(response > limits["response"], time):
        if not explained(first, last):
            blame = network_suspicion(values, time[first], time[last], limits)
            add("response", blame.idxmax(), first, last, response.iloc[first:last + 1].max())
    columns = ["part", "rule", "start", "end", "value"]
    return pd.DataFrame(found, columns=columns).sort_values("start", ignore_index=True)


# ---------------------------------------------------------------- step 2 alone: the time is given

def rank_parts(values, start, end, limits):
    """Rank all 15 parts between start and end. The most suspicious part comes first.

    Silence comes first, because nothing else explains it. Otherwise we ask how far a server is
    beyond the limits: 1.0 = exactly at the limit.
    """
    after = end + pd.Timedelta("2min")
    quiet = silence(values)[start:after].mean()
    writes = writes_against_twins(values)[start:after].mean()
    drop = np.log(writes.clip(upper=1)) / np.log(limits["writes"])
    slow = network_suspicion(values, start, end, limits)
    rows = []
    for part in SERVERS + DISK_PARTS:
        score = {"silence": 10 * quiet[part] if quiet[part] > 0.3 else 0.0}
        if part in SERVERS:
            score["writes"] = drop[part]
            score["response"] = slow[part]
        rule = max(score, key=lambda k: np.nan_to_num(score[k]))
        rows.append({"part": part, "score": np.nan_to_num(score[rule]), "rule": rule})
    return pd.DataFrame(rows).sort_values("score", ascending=False, kind="stable", ignore_index=True)


# ---------------------------------------------------------------- count the results

def events(truth):
    """Failures that overlap belong to one event. Two dead programs at once are one event with two parts."""
    result = []
    for f in truth.sort_values("start").itertuples():
        if result and f.start <= result[-1]["end"]:
            result[-1]["parts"].add(f.part)
            result[-1]["end"] = max(result[-1]["end"], f.end)
        else:
            result.append({"parts": {f.part}, "start": f.start, "end": f.end})
    return result


def check(found, truth, patience="20min"):
    """Compare our list with the true answer. Returns (one row per true failure, false alarms).

    A failure is found if one of our problems overlaps it, up to 20 minutes after its end, because the
    rules look back 20 minutes. It is found "with the right part" if that problem names the part.
    """
    wait = pd.Timedelta(patience)
    close = pd.Timedelta("3min")

    def touching(start, end):
        return found[(found["start"] <= end + wait) & (found["end"] >= start - close)]

    rows = []
    for f in truth.itertuples():
        near = touching(f.start, f.end)
        right = near[near["part"] == f.part]
        delay = (right["start"].min() - f.start).total_seconds() / 60 if len(right) else np.nan
        rows.append({"part": f.part, "start": f.start, "end": f.end, "found": len(near) > 0,
                     "right_part": len(right) > 0, "minutes_late": delay})
    explained = set()
    for f in truth.itertuples():
        explained |= set(touching(f.start, f.end).index)
    return pd.DataFrame(rows), found.drop(index=explained)


def limits_for_each_part(table):
    """For every part of the split: limits learned from the normal recordings of the OTHER parts."""
    normal = table[(table["kind"] == "normal") & (table["part"] != "locked")]
    worst = pd.DataFrame([extremes(load(i).values) for i in normal.index], normal.index)
    return {p: learn_limits(worst[normal["part"] != p]) for p in sorted(normal["part"].unique())}, worst


def failure_name(info):
    """The four kinds of failure in words."""
    if info["pattern"] == "Degradation":
        return "slow network"
    return {"disk": "disk disconnected", "server": "server cut off", "program": "program stopped"}.get(info["kind"], "normal")


def run_all(table, limits, original=False, fill=False):
    """Inspect every recording of `table` with the limits that did not see it.

    Returns three tables: every true failure (found or not), every false alarm, and the ranking with the time given.
    original=True uses the uncorrected labels. fill=True fills gaps with the last known value first.
    """
    hits, false_alarms, ranking = [], [], []
    for name, info in table.iterrows():
        recording = load(name)
        values = recording.values.ffill() if fill else recording.values
        truth = failures(recording, original)
        kind = {"id": name, "failure": failure_name(info), "pattern": info["pattern"]}
        hit, wrong = check(inspect(values, limits[info["part"]]), truth)
        hits.append(hit.assign(**kind))
        false_alarms.append(wrong.assign(**kind))
        for e in events(truth):
            order = rank_parts(values, e["start"], e["end"], limits[info["part"]])
            place = order.index[order["part"].isin(e["parts"])][0] + 1
            ranking.append({**kind, "broken": len(e["parts"]), "first": order["part"][0], "rule": order["rule"][0],
                            "place": place, "right_first": place == 1})
    def together(tables):
        return pd.concat([t for t in tables if len(t)] or tables[:1], ignore_index=True)

    return together(hits), together(false_alarms), pd.DataFrame(ranking)
