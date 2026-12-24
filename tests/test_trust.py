"""The hand calculations of notebook T1, and rules that keep the checks fair."""
import numpy as np
import pandas as pd
import pytest

from src import trust as T


def test_removed_by_hand():
    assert T.removed(9, 3, 1) == pytest.approx(0.75)


def test_stated_share_by_hand():
    normal = np.arange(1, 1000)                          # 999 normal scores: 1 to 999
    assert T.stated_share(996, normal) == pytest.approx(0.005)       # four are at least 996


def test_real_share_is_right_when_nothing_changed_and_wrong_after_a_drift():
    rng = np.random.default_rng(0)
    old, new = rng.normal(size=20000), rng.normal(size=20000)
    assert T.real_share(new, old, 0.05) == pytest.approx(0.05, abs=0.01)
    assert T.real_share(new + 1, old, 0.05) > 0.2


def test_only_the_blamed_minute_matters_for_layer_1():
    index = pd.date_range("2020", periods=300, freq="min")
    value = pd.Series(np.random.default_rng(0).normal(100, 1, 300), index=index)
    data = pd.DataFrame({"value": value, "part": "fit", "real": True, "label": 0})
    scorer = T.PointScorer("L1", data, {})
    pieces = value.to_numpy()[None, -T.LOOK:].copy()
    pieces[0, -1] = 150
    result = T.repair_minutes(scorer, pieces, np.array([100.0]), np.array([100.0]), limit=10, usual=0.7).loc[0]
    assert (result["blamed: stops"], result["random: stops"], result["rival: stops"]) == (1, 0, 0)


def test_replace_stretch_changes_only_the_stretch():
    out = T.replace_stretch(np.zeros((2, 10)), np.ones((2, 10)), np.array([2, 5]), np.array([3, 3]))
    assert out.sum(axis=1).tolist() == [3, 3] and out[0, 2:5].all() and out[1, 5:8].all()


def test_repaired_beat_joins_without_a_jump_and_leaves_the_rest():
    signal = np.random.default_rng(0).normal(size=2000)
    normal = np.zeros(T.LEFT + T.RIGHT)
    normal[T.LEFT] = 1.0
    first, new = T.repair_one_beat(signal, np.array([500, 580, 800]), 1, normal)
    assert first == 500 + T.RIGHT and first + len(new) == 800 - T.LEFT        # the neighbours are untouched
    assert new[0] == pytest.approx(signal[first]) and new[-1] == pytest.approx(signal[first + len(new)])


def test_repair_puts_the_beat_in_the_middle():
    normal = np.zeros(T.LEFT + T.RIGHT)
    normal[T.LEFT] = 1.0
    first, new = T.repair_one_beat(np.zeros(2000), np.array([500, 580, 800]), 1, normal)
    assert first + new.argmax() == 650
