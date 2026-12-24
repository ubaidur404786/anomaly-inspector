"""Result figures of the training scripts. The same pictures as in the notebooks."""
import matplotlib.pyplot as plt
import numpy as np

from src import plots


def loss(histories, kinds, rows, name, log=False):
    """One line per seed. histories[kind, layer, seed] is a table; rows is [(layer, title), ...]."""
    fig, axes = plt.subplots(len(rows), len(kinds), figsize=(13, 3 * len(rows)), squeeze=False)
    for column, kind in enumerate(kinds):
        for row, (layer, title) in enumerate(rows):
            ax = axes[row, column]
            for i, key in enumerate(k for k in histories if k[:2] == (kind, layer)):
                ax.plot(histories[key]["training loss"], color=plots.SIGNAL, lw=1.2, label=None if i else "training")
                ax.plot(histories[key]["check loss"], color=plots.INK, lw=1.2, ls="--", label=None if i else "check")
            if log:
                ax.set_yscale("log")
            ax.set_title(f"{kind.capitalize()}: {title}")
            ax.set_xlabel("Round of training (epoch)")
        axes[0, 0].set_ylabel("Loss")
    axes[0, 0].legend()
    fig.tight_layout()
    plots.save(fig, name)
    plt.close(fig)


def matrix(ax, cells, title, word="anomaly"):
    """A confusion matrix: blue boxes are right answers, red boxes are mistakes. cells holds text."""
    for row in range(2):
        for column in range(2):
            color = plots.SIGNAL if row == column else plots.ALERT
            ax.add_patch(plt.Rectangle((column, 1 - row), 0.98, 0.98, lw=0, color=color, alpha=0.18))
            ax.text(column + 0.49, 1.49 - row, cells[row][column], ha="center", va="center", fontsize=13,
                    fontweight="bold")
    ax.set_xlim(0, 2)
    ax.set_ylim(0, 2)
    ax.set_xticks([0.5, 1.5], ["we said\nnormal", f"we said\n{word}"])
    ax.set_yticks([1.5, 0.5], ["truly\nnormal", f"truly\n{word}"])
    ax.tick_params(length=0)
    ax.grid(False)
    ax.spines[:].set_visible(False)
    ax.set_title(title)


def compare(every_run, group, name, xlabel):
    """F1 of every method: the bar is the average, the black line goes from the worst to the best seed."""
    grouped = every_run.groupby([group, "method"], sort=False)["F1"]
    average, lowest, highest = grouped.mean(), grouped.min(), grouped.max()
    kinds = list(dict.fromkeys(every_run[group]))
    fig, axes = plt.subplots(1, len(kinds), figsize=(13, 3.8), sharey=True)
    for ax, kind in zip(axes, kinds):
        f1 = average[kind][::-1]
        ax.barh(f1.index, f1, height=0.6, color=[plots.SIGNAL if m == "Cascade" else plots.NORMAL for m in f1.index])
        for row, method in enumerate(f1.index):
            low, high = lowest[kind, method], highest[kind, method]
            ax.plot([low, high], [row, row], color=plots.INK, lw=1.5)
            ax.text(high + 0.02, row, f"{f1[method]:.2f}", va="center")
        ax.set_xlim(0, 1.15)
        ax.set_xticks([0, 0.5, 1])
        ax.grid(False, axis="y")
        ax.set_title(kind.capitalize())
        ax.set_xlabel(xlabel)
    fig.tight_layout()
    plots.save(fig, name)
    plt.close(fig)


def reasons(cards, name):
    """One row per layer: the picture on the left, the sentences on the right. cards is [(title, reason), ...]."""
    fig = plt.figure(figsize=(13, 3.15 * len(cards)))
    grid = fig.add_gridspec(len(cards), 2, width_ratios=[2, 1], hspace=0.62, wspace=0.06)
    for row, (title, reason) in enumerate(cards):
        ax = fig.add_subplot(grid[row, 0])
        reason["draw"](ax)
        ax.set_title(title)
        text = fig.add_subplot(grid[row, 1])
        text.axis("off")
        for y, heading, part in [(1, "What:", "what"), (0.61, "Why:", "why"), (0.18, "How unusual:", "how_unusual")]:
            text.text(0, y, heading, fontweight="bold", va="top")
            text.text(0, y - 0.12, reason[part], va="top")
    plots.save(fig, name)
    plt.close(fig)


def beats_result(data, found, name):
    """Every dot is one heartbeat. data[kind] = (title, test beats); found[kind] = True where we gave an alert."""
    fig, axes = plt.subplots(len(data), 1, figsize=(12, 3 * len(data)), sharex=True)
    for ax, (kind, (title, beats)) in zip(axes, data.items()):
        marked, strange = np.asarray(found[kind]), beats["abnormal"].to_numpy()
        groups = [(~marked & ~strange, dict(marker="o", ms=2.5, color=plots.NORMAL), "normal"),
                  (marked & strange, dict(marker="o", ms=4, color=plots.ALERT), "caught"),
                  (~marked & strange, dict(marker="o", ms=7, mfc="white", mec=plots.INK, mew=1.6), "missed"),
                  (marked & ~strange, dict(marker="x", ms=7, color=plots.INK, mew=2), "false alarm")]
        for chosen, look, word in groups:
            ax.plot(beats["second"][chosen] / 60, beats["interval"][chosen], ls="", label=f"{word} ({chosen.sum()})", **look)
        ax.set_title(title)
        ax.set_ylabel("Seconds since\nthe last beat")
        ax.legend(loc="lower right", bbox_to_anchor=(1, 1), ncols=4)
    axes[-1].set_xlabel("Minutes since the start of the recording")
    fig.tight_layout()
    plots.save(fig, name)
    plt.close(fig)
