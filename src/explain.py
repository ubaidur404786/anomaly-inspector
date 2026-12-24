"""Explain one alert: which numbers caused it, in plain sentences and one picture.

Every number in a sentence is measured. No sentence is invented by a language model.
"""
import textwrap

import numpy as np
import pandas as pd

from src import beats as beats_module
from src import layers, models, plots

FEATURE_WORDS = {
    "value": "the value itself",
    "jump": "the jump from one minute before",
    "against last 10 minutes": "the difference from the last 10 minutes",
    "against last hour": "the difference from the last hour",
    "against same time": "the difference from the same time on earlier days",
}


def number(x):
    """Write a number the way people read it."""
    return f"{x:,.0f}" if abs(x) >= 100 or x == round(x) else f"{x:.1f}"


def forest_reasons(forest, row, usual):
    """How much does the score fall when one fact is set back to its usual value?"""
    names = list(row.index)
    table = np.tile(row.to_numpy(float), (len(names) + 1, 1))    # row 0 stays as it was
    for i, name in enumerate(names):
        table[i + 1, i] = usual[name]                            # change one fact only
    score = -forest.score_samples(table)
    return pd.Series(score[0] - score[1:], index=names).sort_values()


def how_unusual(score, normal_scores):
    """Compare with unseen normal minutes. Returns the sentence and the share."""
    normal_scores = np.asarray(normal_scores)
    normal_scores = normal_scores[np.isfinite(normal_scores)]
    at_least = int((normal_scores >= score).sum())
    share = (1 + at_least) / (1 + len(normal_scores))
    count = "None" if at_least == 0 else f"Only {at_least}"
    return f"{count} of {len(normal_scores):,} normal minutes\nlooked this unusual.", share


def explain(name, time, value, data, trained, limit, score):
    """Explain the alert of layer `name` at `time`.

    value    the input of this layer (in the cascade, earlier alerts are hidden)
    score    all scores of this layer
    Returns a dictionary with the sentences and a function that draws the evidence.
    """
    fit = (data["part"] == "fit") & data["real"]
    seen = value[time]
    when = f"{time:%d %B at %H:%M}"
    part = value[time - pd.Timedelta(minutes=60) : time + pd.Timedelta(minutes=30)]

    def base(ax):
        ax.plot(part, color=plots.SIGNAL)
        ax.set_xlim(part.index[0], part.index[-1])
        ax.set_ylabel("Value")
        ax.xaxis.set_major_locator(plots.mdates.AutoDateLocator(maxticks=6))
        ax.xaxis.set_major_formatter(plots.mdates.DateFormatter("%H:%M"))

    def point(ax):
        ax.plot([time], [seen], "o", color=plots.ALERT, ms=8, zorder=5)

    if name == "L1":
        center, spread = layers.center_and_spread(value[fit])
        low, high = center - limit * spread, center + limit * spread
        what = f"On {when} the value\nwas {number(seen)}. The usual value is about {number(center)}."
        edge = f"below {number(low)}" if seen < center else f"above {number(high)}"
        why = f"Values {edge} are outside\nthe usual range."

        def draw(ax):
            base(ax)
            bottom, top = ax.get_ylim()
            ax.axhspan(max(low, bottom), min(high, top), color=plots.NORMAL, alpha=0.3, lw=0)
            ax.text(part.index[1], min(high, top), "usual range", va="top", color=plots.SOFT_INK)
            point(ax)

    elif name == "L2":
        expected = layers.same_time(value)
        what = f"On {when} the value\nwas {number(seen)}."
        why = f"At this time of day we usually see\nabout {number(expected[time])}."

        def draw(ax):
            for day in range(1, 8):
                ax.plot(part.index, value.shift(1440 * day).reindex(part.index), color=plots.NORMAL, lw=1,
                        label="the 7 days before" if day == 1 else None)
            base(ax)
            point(ax)
            ax.legend(loc="lower right", bbox_to_anchor=(1, 1))

    elif name == "L3":
        features = layers.make_features(value)
        learn = fit & (data["label"] == 0)
        reasons = forest_reasons(trained["L3"], features.loc[time], features[learn].median())
        top = reasons.index[-1]
        what = f"On {when} the value\nwas {number(seen)}."
        why = textwrap.fill(f"Most unusual: {FEATURE_WORDS[top]} ({features.loc[time, top]:+,.1f}).", 44)

        def draw(ax):
            words = [FEATURE_WORDS[n].replace("the difference from ", "difference from ") for n in reasons.index]
            colors = [plots.ALERT if n == top else plots.NORMAL for n in reasons.index]
            ax.barh(words, reasons, color=colors, height=0.6)
            ax.axvline(0, color=plots.SOFT_INK, lw=0.8)
            ax.grid(False, axis="y")
            ax.set_xlabel("How much the score falls when this part is made usual")

    else:
        predicted = models.predict(trained[name], value)
        what = f"On {when} we expected\nabout {number(predicted[time])}. We saw {number(seen)}."
        why = "The value does not follow from\nthe two hours before it."

        def draw(ax):
            base(ax)
            line = predicted.reindex(part.index)
            ax.plot(line, color=plots.INK, lw=1.3, ls="--", label="expected")
            ax.fill_between(part.index, part, line, color=plots.ALERT, alpha=0.2, lw=0)
            point(ax)
            ax.legend(loc="lower right", bbox_to_anchor=(1, 1))

    normal = (data["part"] == "limit") & (data["label"] == 0) & data["real"]
    sentence, share = how_unusual(score[time], score[normal])
    return {"what": what, "why": why, "how_unusual": sentence, "share": share, "draw": draw}


# ---------------------------------------------------------------- heartbeats

BEAT_PARTS = {"before the spike": (0, 135), "the main spike": (135, 207), "after the spike": (207, 288)}


def part_reasons(trained, shape):
    """Which part of the beat holds the left-over of layer 3? Returns shares that add up to 1.

    We do not use the "what if" question of forest_reasons here. The score of a forest stops
    rising far away from the training beats, so changing one part would often change nothing.
    """
    pca, _ = trained
    squared = (shape - pca.inverse_transform(pca.transform(shape[None]))[0]) ** 2
    parts = {name: squared[first:last].sum() for name, (first, last) in BEAT_PARTS.items()}
    return (pd.Series(parts) / squared.sum()).sort_values()


def explain_beat(name, row, signal, beats, shapes, trained, score):
    """Explain why layer `name` marked the beat in this row. Returns the same dictionary as explain()."""
    learn = beats_module.is_learn(beats)
    shape, beat = shapes[row], beats.loc[row]
    seconds = (np.arange(shapes.shape[1]) - beats_module.BEFORE) / 360
    when = f"{int(beat['second'] // 60)}:{beat['second'] % 60:04.1f}"

    def axes(ax):
        ax.set_xlabel("Seconds from the beat")
        ax.set_ylabel("Signal (mV)")
        ax.set_xlim(seconds[0], seconds[-1])

    if name == "L1":
        facts = beats_module.make_facts(beats, shapes)
        fact = beats_module.layer1_parts(facts, learn).loc[row].idxmax()
        seen, normal = facts.loc[row, fact], facts.loc[learn, fact].median()
        if fact == "interval":
            what = f"The heartbeat at {when} came early."
            why = f"It came {seen:.2f} s after the last beat.\nThe usual time is about {normal:.2f} s."
        else:
            word = {"height": "height", "spread": "spread (width and height together)"}[fact]
            what = f"The heartbeat at {when}\nhas an unusual size."
            why = textwrap.fill(f"Its {word} is {seen:.2f} mV. The usual value is about {normal:.2f} mV.", 44)

        def draw(ax):
            place = int(beat["sample"])
            first, last = max(0, place - 900), min(len(signal), place + 540)
            ax.plot((np.arange(first, last) - place) / 360, signal[first:last], color=plots.SIGNAL)
            ax.axvspan(-0.1, 0.12, color=plots.ALERT, alpha=0.22, lw=0)
            near = beats[(beats["sample"] > first) & (beats["sample"] <= place)]
            top = signal[first:last].max()
            for now, before in zip(near["second"][1:], near["second"]):
                mine = now == beat["second"]
                color = plots.ALERT if mine else plots.SOFT_INK
                ax.annotate("", (now - beat["second"], top * 1.08), (before - beat["second"], top * 1.08),
                            arrowprops=dict(arrowstyle="<->", color=color, lw=1.5 if mine else 1))
                ax.text((now + before) / 2 - beat["second"], top * 1.13, f"{now - before:.2f} s", ha="center",
                        color=plots.INK, fontweight="bold" if mine else "normal")
            axes(ax)
            ax.set_xlim(-2.5, 1.5)
            ax.set_ylim(top=top * 1.35)

    elif name == "L2":
        _, closest = beats_module.layer2(shapes, learn)
        what = f"The heartbeat at {when}\nhas an unusual shape."
        why = f"None of the {learn.sum():,} normal beats we\nlearned from looks like it."

        def draw(ax):
            both = beats_module.same_scale(shapes[[row, closest[row]]])
            ax.plot(seconds, both[1], color=plots.SOFT_INK, ls="--", label="closest normal beat")
            ax.plot(seconds, both[0], color=plots.ALERT, lw=2, label="this beat")
            ax.fill_between(seconds, both[0], both[1], color=plots.ALERT, alpha=0.12, lw=0)
            axes(ax)
            ax.set_ylabel("Same scale")
            ax.legend(loc="lower right", bbox_to_anchor=(1, 1), ncols=2)

    elif name == "L3":
        reasons = part_reasons(trained["L3"], shape)
        top_part = reasons.index[-1]
        what = f"The heartbeat at {when}\nhas an unusual shape."
        place = "in the main spike" if top_part == "the main spike" else top_part
        why = (f"Shapes learned from normal beats cannot\nbuild it. {100 * reasons.iloc[-1]:.0f}% of the difference\n"
               f"is {place}.")

        def draw(ax):
            ax.barh(reasons.index, 100 * reasons, color=[plots.NORMAL] * 2 + [plots.ALERT], height=0.6)
            ax.grid(False, axis="y")
            ax.set_xlabel("Share of the difference (%)")

    else:
        redrawn = models.rebuild(trained[name], shape[None])[0]
        what = f"The network could not redraw\nthe heartbeat at {when}."
        why = "It only learned to draw normal beats.\nThe red area is what it got wrong."

        def draw(ax):
            ax.plot(seconds, shape, color=plots.SIGNAL, label="this beat")
            ax.plot(seconds, redrawn, color=plots.INK, lw=1.3, ls="--", label="redrawn")
            ax.fill_between(seconds, shape, redrawn, color=plots.ALERT, alpha=0.25, lw=0)
            axes(ax)
            ax.legend(loc="lower right", bbox_to_anchor=(1, 1), ncols=2)

    normal_beats = ((beats["part"] == "limit") & ~beats["abnormal"]).to_numpy()
    sentence, share = how_unusual(score[row], score[normal_beats])
    return {"what": what, "why": why, "how_unusual": sentence.replace("minutes", "heartbeats"), "share": share,
            "draw": draw}


# ---------------------------------------------------------------- SEA-Net: which moments made the decision?

def top_moments(moments, top_frac=0.1):
    """The moments whose average IS the window score. Returns True or False for every moment."""
    k = max(1, int(np.ceil(top_frac * len(moments))))
    chosen = np.zeros(len(moments), bool)
    chosen[np.argsort(-moments)[:k]] = True
    return chosen


def explain_window(start, signal, moments, beats, score, normal_scores, rate=180):
    """Explain one alert of SEA-Net. Returns the same dictionary as explain(), plus the time of the top beat.

    signal, moments   the values and the moment scores of this window
    The reason is exact for the model: only the marked moments enter the window score.
    """
    seconds = np.arange(len(moments)) / rate
    chosen = top_moments(moments)
    rows = np.abs(beats["second"].to_numpy()[:, None] - (start + seconds[chosen])[None]).argmin(axis=0)
    names, sizes = np.unique(rows, return_counts=True)
    top, share = names[sizes.argmax()], sizes.max() / sizes.sum()
    second = beats["second"].iloc[top]
    interval = second - beats["second"].iloc[top - 1]
    usual = beats["second"].diff().median()
    what = f"Something is unusual near the\nheartbeat at {int(second // 60)}:{second % 60:04.1f}."
    why = (f"The red moments made the decision.\n{100 * share:.0f}% of them are around this beat.\n"
           f"It came {interval:.2f} s after the last one\n(usual: {usual:.2f} s).")

    def draw(ax):
        ax.plot(seconds, signal, color=plots.SIGNAL)
        edges = np.flatnonzero(np.diff(np.r_[0, chosen.astype(int), 0]))
        for i, (first, last) in enumerate(zip(edges[::2], edges[1::2])):
            ax.axvspan(first / rate, last / rate, color=plots.ALERT, alpha=0.3, lw=0,
                       label="moments that made the decision" if i == 0 else None)
        ax.set_xlim(0, seconds[-1])
        ax.set_xlabel("Seconds in this window")
        ax.set_ylabel("Signal (mV)")
        ax.legend(loc="lower right", bbox_to_anchor=(1, 1))

    sentence, part = how_unusual(score, normal_scores)
    return {"what": what, "why": why, "how_unusual": sentence.replace("minutes", "windows"), "share": part,
            "draw": draw, "second": second}
