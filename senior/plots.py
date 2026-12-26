"""Figures for Senior Inspector. Same colours as the first part: red is the blamed part, grey are its twins."""
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

from src.plots import ALERT, INK, NORMAL, SIGNAL, SOFT_INK, set_style  # noqa: F401  (used by the notebooks)
from senior.data import DISKS, SERVERS, part_name

FIGURES = Path(__file__).resolve().parent / "figures"
TWIN = "#8a8a8a"


def save(fig, name):
    FIGURES.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIGURES / f"{name}.png", bbox_inches="tight", facecolor="white")


def draw_system(ax, broken=(), scale=1.0):
    """Draw customers, three servers and their disks. `broken` holds parts such as store2 or store1-g1disk01."""
    def box(x, y, w, h, text, bad, size=11):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0,rounding_size=0.08", lw=1.3,
                                    fc="#fbe3e3" if bad else "white", ec=ALERT if bad else "#9a9a9a"))
        ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=size * scale,
                color=ALERT if bad else INK, fontweight="bold" if bad else "normal")

    box(3.6, 4.3, 4.8, 0.6, "Customers save and open files", False)
    for k, server in enumerate(SERVERS):
        x = k * 4.1
        bad = server in broken
        ax.plot([6, x + 1.9], [4.3, 3.45], color="#c2c2c2", lw=1.2, zorder=0)
        ax.add_patch(FancyBboxPatch((x, 0), 3.8, 3.45, boxstyle="round,pad=0,rounding_size=0.1", lw=2 if bad else 1.3,
                                    fc="#fdf3f3" if bad else "#f7f7f7", ec=ALERT if bad else "#9a9a9a"))
        name = part_name(server).capitalize()
        ax.text(x + 1.9, 2.95, name, ha="center", va="center", fontsize=12.5 * scale,
                fontweight="bold", color=ALERT if bad else INK)
        for j, disk in enumerate(DISKS):
            box(x + 0.2 + 1.75 * (j % 2), 1.35 - 1.05 * (j // 2), 1.65, 0.85, disk, f"{server}-{disk}" in broken, 9.5)
    ax.set_xlim(-0.1, 12.1)
    ax.set_ylim(-0.1, 5)
    ax.axis("off")
