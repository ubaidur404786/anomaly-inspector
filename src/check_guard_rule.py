"""Should a layer that cannot improve the result stay "on guard", or be switched off?

In S4 the guard limit caused 148 false alarms in an easy record. Here we compare three rules:
    guard   limit = the highest normal score so far (the rule used in P5 and S4)
    own     limit = the layer's own limit, as when it runs alone (the fix we planned in S4)
    off     the layer gives no alerts

We look at three groups of people, one after the other:
    choose  6 patients, to choose between the rules
    test    21 new patients, to check the choice
    fresh   16 more patients, used for no rule before. They check what we learned from `test`

Run from the project folder:  python -m src.check_guard_rule
"""
import numpy as np
import pandas as pd
from tqdm import tqdm

from src import beats as B
from src import patients as P
from src.evaluate import choose_beat_limit, count_beats

RULES = ["guard", "own", "off"]
# Record 119 is left out: it is the record in which we found the problem.
GROUPS = {"choose": P.CHOOSE, "test": P.TEST, "fresh": [r for r in P.LEARN if r != 119]}


def cascade(beats, scores, rule):
    """The cascade of src/beats.py with one of the three rules. Returns True for every marked beat."""
    part, abnormal = (beats["part"] == "limit").to_numpy(), beats["abnormal"].to_numpy()
    seen_normal = (beats["part"] != "test").to_numpy() & ~abnormal
    marked = np.zeros(len(beats), bool)
    for name in B.NAMES:
        score = scores[name].to_numpy()
        limit = choose_beat_limit(score[part], abnormal[part], marked[part])
        if np.isinf(limit) and rule != "off":
            limit = score[seen_normal & ~marked].max()
            own = choose_beat_limit(score[part], abnormal[part])
            if rule == "own" and np.isfinite(own):
                limit = max(limit, own)
        marked |= score > limit
    return marked


def main():
    rows = []
    for group, records in GROUPS.items():
        for record in tqdm(records, desc=f"{group} patients"):
            beats, scores = P.get_layers(record)              # trains two small networks the first time
            test = (beats["part"] == "test").to_numpy()
            for rule in RULES:
                result = count_beats(cascade(beats, scores, rule)[test], beats["abnormal"][test])
                rows.append({"group": group, "record": record, "rule": rule,
                             **{k: result[k] for k in ["abnormal", "caught", "normal", "false alarms"]}})
    table = pd.DataFrame(rows)
    table.to_csv("results/guard_rule_check.csv", index=False)

    total = table.groupby(["group", "rule"], sort=False)[["abnormal", "caught", "normal", "false alarms"]].sum()
    precision = total["caught"] / (total["caught"] + total["false alarms"])
    recall = total["caught"] / total["abnormal"]
    total["F1"] = (2 * precision * recall / (precision + recall)).round(3)
    print(total)


if __name__ == "__main__":
    main()
