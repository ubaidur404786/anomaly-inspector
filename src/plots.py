"""Figures shared by all notebooks: one look, one meaning per colour."""
from pathlib import Path

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from src.evaluate import find_events, join_alerts

FIGURES = Path(__file__).resolve().parent.parent / "docs/figures"

SIGNAL = "#257de0"   # blue: the measured signal
ALERT = "#dc3c3d"    # red: what our system marked
NORMAL = "#c2c2c2"   # grey: the usual range, or a normal example
INK = "#191919"      # main text
SOFT_INK = "#666666" # smaller text


def set_style():
    """Use the same clean style in every notebook."""
    plt.rcParams.update({
        "figure.figsize": (11, 3.6), "figure.dpi": 110, "savefig.dpi": 160,
        "font.family": ["Segoe UI", "DejaVu Sans"], "font.size": 10.5,
        "axes.titlesize": 12.5, "axes.titleweight": "bold", "axes.titlelocation": "left",
        "axes.spines.top": False, "axes.spines.right": False,
        "axes.edgecolor": "#c2c2c2", "axes.labelcolor": SOFT_INK,
        "xtick.color": SOFT_INK, "ytick.color": SOFT_INK, "text.color": INK,
        "axes.grid": True, "axes.axisbelow": True, "grid.color": "#e7e7e7", "grid.linewidth": 0.7,
        "lines.linewidth": 1.5, "legend.frameon": False,
    })


def save(fig, name):
    """Save a figure in docs/figures."""
    FIGURES.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIGURES / f"{name}.png", bbox_inches="tight", facecolor="white")


def _number(value):
    """Turn a time or a plain number into a number, so distances can be compared."""
    return mdates.date2num(value) if isinstance(value, pd.Timestamp) else float(value)


def mark_alerts(ax, alerts, selected=None):
    """Shade each (start, end) alert and write its number above the chart.

    Close numbers are placed on different rows, so they never overlap.
    """
    left, right = ax.get_xlim()
    width = right - left
    last_on_row = {}
    for number, (start, end) in enumerate(alerts, 1):
        start, end = _number(start), _number(end)
        middle = (start + end) / 2
        half = max(end - start, width * 0.003) / 2  # very short alerts stay visible
        chosen = number == selected
        ax.axvspan(middle - half, middle + half, color=ALERT, alpha=0.45 if chosen else 0.22, lw=0)

        row = 0
        while middle - last_on_row.get(row, -float("inf")) < width * 0.035:
            row += 1
        last_on_row[row] = middle
        ax.annotate(f"#{number}", (middle, 1), xycoords=("data", "axes fraction"),
                    xytext=(0, 5 + 13 * row), textcoords="offset points", ha="center", fontsize=9.5,
                    fontweight="bold" if chosen else "normal",
                    color="white" if chosen else INK,
                    bbox=dict(boxstyle="round,pad=0.2", fc=ALERT, ec="none") if chosen else None)
    ax.set_xlim(left, right)


def show_result(ax, data, marked):
    """Draw a series with three marks: caught event, missed event, false alarm.

    data needs the columns value and label. marked is True where we gave an alert.
    """
    value, label, marked = data["value"], data["label"].to_numpy(), np.asarray(marked).astype(bool)
    ax.plot(value, color=SIGNAL, lw=0.6)
    usual = value.median()

    def peak(first, last):   # the most extreme minute, a good place for the mark
        part = value.iloc[first:last + 1]
        return (part - usual).abs().idxmax()

    caught, missed, false = [], [], []
    for first, last in find_events(label):
        (caught if marked[first:last + 1].any() else missed).append(peak(first, last))
    for first, last in join_alerts(marked):
        if not (marked & (label == 1))[first:last + 1].any():
            false.append(peak(first, last))
    ax.plot(caught, value[caught], "o", color=ALERT, ms=6, label=f"caught ({len(caught)})")
    ax.plot(missed, value[missed], "o", mfc="white", mec=INK, mew=1.6, ms=7, label=f"missed ({len(missed)})")
    ax.plot(false, value[false], "x", color=INK, mew=2, ms=7, label=f"false alarm ({len(false)})")
    ax.set_xlim(value.index[0], value.index[-1])
    ax.xaxis.set_major_locator(mdates.WeekdayLocator(byweekday=mdates.MO, interval=1 if len(value) < 50000 else 2))
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
    ax.legend(loc="lower right", bbox_to_anchor=(1, 1), ncols=3)


def alert_card(signal, alerts, list_lines, true_windows, selected, draw_evidence, what, why, how_unusual,
               title, ylabel, time_format=None):
    """Draw the main figure of the project: find, highlight, explain.

    signal          values with time as the index
    alerts          list of (start, end)
    list_lines      (when, what) for each alert, two short texts
    true_windows    labelled problems, shown in a separate strip
    selected        number of the alert to explain (the first alert is 1)
    draw_evidence   function that draws the evidence picture on the axis it receives
    what, why, how_unusual   the three sentences of the explanation
    time_format     how to write the time below the chart, for example "%M:%S"; default is day and month
    """
    fig = plt.figure(figsize=(13, 8.2))
    grid = fig.add_gridspec(2, 2, height_ratios=[3.4, 3], width_ratios=[2.35, 1], hspace=0.33, wspace=0.06)
    top = grid[0, 0].subgridspec(2, 1, height_ratios=[3, 0.2], hspace=0.08)

    # 1. Find and 2. Highlight
    ax = fig.add_subplot(top[0])
    ax.plot(signal.index, signal.values, color=SIGNAL, lw=1)
    ax.set_xlim(signal.index[0], signal.index[-1])
    ax.set_ylabel(ylabel)
    mark_alerts(ax, alerts, selected)
    ax.tick_params(labelbottom=False, bottom=False)

    # The true labels have their own strip, so false alarms are easy to see.
    strip = fig.add_subplot(top[1], sharex=ax)
    shortest = (signal.index[-1] - signal.index[0]) * 0.003   # very short problems stay visible
    for start, end in true_windows:
        extra = max(shortest - (end - start), pd.Timedelta(0)) / 2
        strip.axvspan(start - extra, end + extra, color=INK, lw=0)
    strip.set_yticks([])
    strip.grid(False)
    strip.set_ylabel("True\nproblems", rotation=0, ha="right", va="center", fontsize=9)
    long = signal.index[-1] - signal.index[0] > pd.Timedelta(days=45)
    strip.xaxis.set_major_locator(mdates.WeekdayLocator(byweekday=mdates.MO, interval=2) if long
                                  else mdates.AutoDateLocator(maxticks=8))
    strip.xaxis.set_major_formatter(mdates.DateFormatter(time_format or "%d %b"))

    # The list of alerts
    side = fig.add_subplot(grid[0, 1])
    side.axis("off")
    longest = max(len(short) for _, short in list_lines)
    side.text(0, 1, "Alerts", fontsize=12.5, fontweight="bold", va="top")
    for i, (when, short) in enumerate(list_lines, 1):
        chosen = i == selected
        y = 0.97 - 0.088 * i
        if chosen:
            side.add_patch(plt.Rectangle((-0.02, y - 0.06), 0.72 if longest < 18 else 1.02, 0.078, color=ALERT, lw=0, clip_on=False))
        for x, words in [(0, f"#{i}"), (0.12, when), (0.36, short)]:
            side.text(x, y, words, va="top", fontsize=10.5, color="white" if chosen else INK,
                      fontweight="bold" if chosen else "normal")

    # 3. Explain
    evidence = fig.add_subplot(grid[1, 0])
    draw_evidence(evidence)
    evidence.set_title(f"Alert #{selected}, seen closely")
    text = fig.add_subplot(grid[1, 1])
    text.axis("off")
    y = 1.0
    for heading, sentence in [("What happened?", what), ("Why is it an alert?", why),
                              ("How unusual is it?", how_unusual)]:
        text.text(0, y, heading, fontsize=11, fontweight="bold", va="top")
        text.text(0, y - 0.085, sentence, fontsize=10.5, va="top", linespacing=1.4)
        y -= 0.155 + 0.083 * (sentence.count("\n") + 1)

    fig.suptitle(title, x=0.125, y=0.985, ha="left", fontsize=16, fontweight="bold")
    return fig
