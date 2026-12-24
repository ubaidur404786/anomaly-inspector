"""Turn scores into alerts, choose limits, and count what was caught."""
import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

JOIN_MINUTES = 10        # marked minutes this close together are one alert
FALSE_PER_DAY = 0.2      # false-alarm budget of one layer: one every 5 days


def find_events(label):
    """Return (first, last) positions of each run of 1s in the labels."""
    edges = np.diff(np.r_[0, np.asarray(label).astype(int), 0])
    return list(zip(np.where(edges == 1)[0], np.where(edges == -1)[0] - 1))


def join_alerts(marked, join=JOIN_MINUTES):
    """Join marked minutes that are close together. Returns (first, last) positions."""
    where = np.flatnonzero(marked)
    if len(where) == 0:
        return []
    groups = np.split(where, np.flatnonzero(np.diff(where) > join) + 1)
    return [(group[0], group[-1]) for group in groups]


def count(marked, label):
    """Count caught events and false alarms.

    An event is caught when at least one of its minutes is marked.
    An alert is false when none of its marked minutes is labelled.
    """
    marked, label = np.asarray(marked).astype(bool), np.asarray(label).astype(int)
    hit = marked & (label == 1)
    events, alerts = find_events(label), join_alerts(marked)
    caught = sum(hit[a:b + 1].any() for a, b in events)
    false = sum(not hit[a:b + 1].any() for a, b in alerts)
    precision = (len(alerts) - false) / len(alerts) if alerts else 0.0
    recall = caught / len(events) if events else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"events": len(events), "caught": int(caught), "alerts": len(alerts), "false alarms": int(false),
            "false per day": round(false / (len(label) / 1440), 2),
            "precision": precision, "recall": recall, "F1": f1}


def choose_limit(score, label, already=None, per_day=FALSE_PER_DAY):
    """Choose the limit of one layer. An alert is a score above the limit.

    Among all limits that respect the false-alarm budget, take the one with the best F1.
    When a range of limits is equally good, take its middle.
    `already` holds minutes marked by earlier layers. The F1 is then the F1 of all layers
    together, and the layer must also catch a new event. When no limit does this, the
    answer is infinity.
    """
    score, label = np.asarray(score, float), np.asarray(label).astype(int)
    already = np.zeros(len(score), bool) if already is None else np.asarray(already)
    score = np.where(already | np.isnan(score), -np.inf, score)
    budget = per_day * len(score) / 1440
    start = count(already, label)

    levels = np.unique(score[np.isfinite(score)])[::-1][:3000]   # highest scores first
    best_f1, best = start["F1"], []
    for i, level in enumerate(levels[:-1]):
        result = count(already | (score >= level), label)
        if result["false alarms"] - start["false alarms"] > budget:
            break
        if result["F1"] > best_f1 + 1e-12 and result["caught"] > start["caught"]:
            best_f1, best = result["F1"], [i]
        elif best and abs(result["F1"] - best_f1) < 1e-12 and i == best[-1] + 1:
            best.append(i)                                       # the same range goes on
    if not best:
        return np.inf
    return float((levels[best[0]] + levels[best[-1] + 1]) / 2)


def confusion(marked, label):
    """Confusion matrix in minutes: rows are the truth, columns are our answer."""
    marked, label = np.asarray(marked).astype(bool), np.asarray(label).astype(bool)
    return pd.DataFrame(
        [[int((~marked & ~label).sum()), int((marked & ~label).sum())],
         [int((~marked & label).sum()), int((marked & label).sum())]],
        index=["truly normal", "truly anomaly"], columns=["we said normal", "we said anomaly"])


def pr_auc(score, label):
    """Area under the precision-recall curve, in minutes. It needs no limit."""
    score, label = np.asarray(score, float), np.asarray(label).astype(int)
    known = np.isfinite(score)                       # minutes without a score are left out
    return float(average_precision_score(label[known], score[known]))


def vus_pr(score, label, widest=10):
    """Volume under the precision-recall surface (Paparrizos et al., 2022).

    Like PR-AUC, but marks close to an event also earn some credit. We widen each event by
    0, 1, ..., `widest` minutes in total, compute the area each time, and take the average.
    """
    score, label = np.asarray(score, float), np.asarray(label).astype(int)
    score = np.where(np.isfinite(score), score, np.nanmin(score))
    order = np.argsort(-score, kind="stable")        # highest scores first
    rank = np.empty(len(score), int)
    rank[order] = np.arange(len(score))
    events = find_events(label)

    areas = []
    for width in range(widest + 1):
        half = width // 2
        soft = label.astype(float)                   # 1 inside an event, falling credit next to it
        for first, last in events:
            for step in range(1, half + 1):
                credit = np.sqrt(1 - step / width)
                for place in (first - step, last + step):
                    if 0 <= place < len(soft):
                        soft[place] = min(1.0, soft[place] + credit)
        found = np.cumsum(soft[order])               # credit found so far
        precision = found / np.arange(1, len(score) + 1)
        zones = find_events(soft > 0)
        first_hit = np.sort([rank[a:b + 1].min() for a, b in zones])
        share_found = np.searchsorted(first_hit, np.arange(len(score)), side="right") / len(zones)
        extra = np.cumsum(np.where(label == 1, 0, soft)[order])      # credit found next to events
        recall = np.minimum(found / (label.sum() + extra / 2), 1) * share_found
        areas.append(float(np.sum(np.diff(np.r_[0, recall]) * precision)))
    return float(np.mean(areas))


def count_beats(marked, abnormal):
    """Count caught beats and false alarms. Here every beat is one thing to judge."""
    marked, abnormal = np.asarray(marked).astype(bool), np.asarray(abnormal).astype(bool)
    caught, false = int((marked & abnormal).sum()), int((marked & ~abnormal).sum())
    precision = caught / (caught + false) if caught + false else 0.0
    recall = caught / abnormal.sum() if abnormal.any() else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"abnormal": int(abnormal.sum()), "caught": caught, "normal": int((~abnormal).sum()),
            "false alarms": false, "precision": precision, "recall": recall, "F1": f1}


def choose_beat_limit(score, abnormal, already=None):
    """The same rule as choose_limit, for beats: the best F1 within the false-alarm budget.

    The budget is one false alarm per 200 normal beats, and at least one.
    """
    score, abnormal = np.asarray(score, float), np.asarray(abnormal).astype(bool)
    already = np.zeros(len(score), bool) if already is None else np.asarray(already)
    score = np.where(already, -np.inf, score)
    budget = max(1, round((~abnormal).sum() / 200))
    start = count_beats(already, abnormal)

    levels = np.unique(score[np.isfinite(score)])[::-1]          # highest scores first
    best_f1, best = start["F1"], []
    for i, level in enumerate(levels[:-1]):
        result = count_beats(already | (score >= level), abnormal)
        if result["false alarms"] - start["false alarms"] > budget:
            break
        if result["F1"] > best_f1 + 1e-12 and result["caught"] > start["caught"]:
            best_f1, best = result["F1"], [i]
    if not best:
        return np.inf
    return float((levels[best[0]] + levels[best[0] + 1]) / 2)
