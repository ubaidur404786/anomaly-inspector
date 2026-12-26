"""Checks for Senior Inspector: a fair split and a correct clock."""
import numpy as np
import pandas as pd
import pytest

from senior import data

needs_shad = pytest.mark.skipif(not data.READY.exists(), reason="SHAD is not downloaded")


def test_split_is_fair():
    table = data.catalog()
    assert len(table) == 215
    assert set(table["part"]) == {"1", "2", "3", "4", "5", "locked"}
    assert (table.groupby("experiment")["part"].nunique() == 1).all()      # repeats stay together
    assert (table.groupby("scenario")["part"].nunique() >= 5).all()        # each failure is in nearly every part


def test_labels_move_earlier_by_the_launch_gap():
    time = pd.date_range("2026-03-20 10:00", periods=60, freq="min")
    labels = pd.DataFrame({"a": (np.arange(60) >= 30) & (np.arange(60) < 40), "b": np.arange(60) >= 50}, time)
    moved = data._correct_clock(labels, 11)
    assert list(np.flatnonzero(moved["a"])) == list(range(19, 29))
    assert list(np.flatnonzero(moved["b"])) == list(range(39, 60))         # lasts until the end
    assert data._correct_clock(labels, 0).equals(labels)


def test_launch_gap_is_read_from_the_text():
    first = pd.Timestamp("2026-03-13 19:26:20")
    assert data._minutes_late("ran on quarry2 starting at2026-03-13 19:15, with", first) == 11
    assert data._minutes_late("Nominal Workload", first) == 0


@needs_shad
def test_locked_part_stays_closed():
    locked = data.catalog().query("part == 'locked'").index[0]
    with pytest.raises(PermissionError):
        data.load(locked)
    assert data.load(locked, open_locked=True).values.shape[1] == 171
