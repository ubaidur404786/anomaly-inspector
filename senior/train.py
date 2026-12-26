"""One command for all numbers of Senior Inspector.

    python -m senior.train              everything that is not there yet, then all notebooks
    python -m senior.train --tables     only the notebooks: all tables and figures from the saved runs, about ten minutes
    python -m senior.train --list       show the steps and what is already done

Delete data/shad_ready to start from zero. That takes most of a day on a small laptop.
At the end, every table in senior/results is compared with the version from before.
"""
import subprocess
import sys
import time

import numpy as np
import pandas as pd

from senior import facts, final, grid, paper, trust, writer
from senior.data import READY, ROOT, SHAD

RESULTS, NOTEBOOKS = ROOT / "senior/results", ROOT / "senior/notebooks"

STEPS = [                                          # what to run, and the file that shows it is done
    ("read the recordings", "senior.data", READY / "sensors.txt"),
    ("methods of the paper", "senior.paper", paper.SAVED / "omni-normal-gaps-3.pkl"),
    ("our networks", "senior.grid", grid.SAVED / "C without twins-3.pkl"),
    ("trees", "senior.boosting", grid.SAVED / "boosting-3.pkl"),
    ("score: paper", "senior.evaluate", RESULTS / "04_all_runs_original_labels.csv"),
    ("score: ours", "senior.evaluate grid", grid.SAVED / "tables/ours-original.json"),
    ("trust checks", "senior.trust", trust.SAVED / "repair.json"),
    ("fact cards", "senior.facts", facts.SAVED / "exact-3.json"),
    *[(f"writer: {name}, untrained", f"senior.writer untrained {name}", writer.SAVED / f"{name}-untrained-1.json") for name in writer.MODELS],
    *[(f"writer: {way}", f"senior.writer train SmolLM2-135M {way}", writer.SAVED / f"SmolLM2-135M-{way}-1.json") for way in ("values", "blanks")],
    ("writer: speed", "senior.writer speed SmolLM2-135M", writer.SAVED / "speed-SmolLM2-135M-blanks.json"),
    ("final networks", "senior.final train", final.RULES),
    ("the locked part", "senior.final open", final.SAVED / "locked/answers.json"),
]


def read_tables():
    return {p.name: p.read_text(encoding="utf-8") for p in sorted(RESULTS.glob("*.csv"))}


def close(old, new, tolerance=0.02):
    """The same table? Numbers may differ a little, because a graphics card does not always round in the same way."""
    from io import StringIO
    a, b = (pd.read_csv(StringIO(t), header=None, dtype=str, keep_default_na=False) for t in (old, new))
    if a.shape != b.shape:
        return False
    for x, y in zip(a.to_numpy().ravel(), b.to_numpy().ravel()):
        if x != y:
            try:
                if not np.isclose(float(x), float(y), rtol=tolerance, atol=tolerance):
                    return False
            except ValueError:
                return False
    return True


def main(only_tables=False):
    if not SHAD.exists() and not (READY / "sensors.txt").exists():
        sys.exit("The data is missing. First: git clone https://github.com/scality/shad data/shad")
    before = read_tables()
    for name, command, proof in [] if only_tables else STEPS:
        if proof.exists():
            print(f"already there: {name}", flush=True)
            continue
        began = time.time()
        print(f"\n=== {name}: python -m {command}", flush=True)
        subprocess.run([sys.executable, "-u", "-m", *command.split()], cwd=ROOT, check=True)
        print(f"=== {name} finished in {(time.time() - began) / 60:.0f} minutes", flush=True)
    for book in sorted(NOTEBOOKS.glob("*.ipynb")):
        began = time.time()
        subprocess.run([sys.executable, "-m", "jupyter", "nbconvert", "--log-level=ERROR", "--to", "notebook", "--execute", "--inplace", str(book)],
                       cwd=ROOT, check=True)
        print(f"notebook {book.stem}: {time.time() - began:.0f} s", flush=True)
    after = read_tables()
    changed = [n for n in after if n in before and before[n] != after[n]]
    far = [n for n in changed if not close(before[n], after[n])]
    print(f"\n{len(after)} tables: {len(after) - len(changed)} identical or new, {len(changed) - len(far)} with tiny differences, {len(far)} different {far or ''}")
    return not far


if __name__ == "__main__":
    if "--list" in sys.argv:
        for step, module, sign in STEPS:
            print(f"{'done' if sign.exists() else 'open':5} {step:35} python -m {module}")
    else:
        sys.exit(0 if main("--tables" in sys.argv) else 1)
