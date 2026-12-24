"""The hand calculations from the notebooks, and the rules that keep the test fair."""
import numpy as np
import pandas as pd
import pytest
import torch

from src import cascade, layers, models
from src.evaluate import choose_limit, count, find_events, join_alerts, vus_pr


def test_robust_score_by_hand():
    center, spread = layers.center_and_spread([10, 11, 10, 12, 11, 50])
    assert center == 11 and (50 - center) / spread == pytest.approx(26.3, abs=0.01)


def test_spread_when_most_values_are_equal():
    center, spread = layers.center_and_spread([0, 0, 0, 0, 5, 0, 0, 90])
    assert (90 - center) / spread == pytest.approx(6.0, abs=0.05)


def test_events_and_alerts():
    assert find_events([0, 1, 1, 0, 1]) == [(1, 2), (4, 4)]
    marked = np.zeros(50, bool)
    marked[[3, 10, 40]] = True
    assert join_alerts(marked) == [(3, 10), (40, 40)]


def test_count():
    label, marked = np.zeros(100, int), np.zeros(100, bool)
    label[10:13] = label[50:52] = 1      # two events
    marked[[11, 80]] = True              # one caught, one false alarm
    result = count(marked, label)
    assert (result["caught"], result["false alarms"], result["F1"]) == (1, 1, 0.5)


def test_limit_takes_the_middle_of_the_gap():
    score, label = np.linspace(0, 1, 1440), np.zeros(1440, int)
    score[700], label[700] = 11, 1
    assert choose_limit(score, label, per_day=0) == pytest.approx(6.0)


def test_hide_keeps_the_time_order():
    hidden = cascade.hide(pd.Series([20.0, 21, 95, 22]), pd.Series([False, False, True, False]))
    assert hidden.tolist() == [20, 21, 21, 22]


def test_vus_of_a_perfect_score_is_one():
    label = np.zeros(500, int)
    label[100:105] = 1
    assert vus_pr(label.astype(float), label, widest=0) == pytest.approx(1.0)


def test_no_layer_looks_ahead():
    """Changing the future must not change any earlier number."""
    rng = np.random.default_rng(0)
    value = pd.Series(rng.normal(100, 5, 1440 * 9))
    changed = value.copy()
    changed.iloc[-200:] += 500
    before = slice(0, len(value) - 201)
    assert np.allclose(layers.make_features(value).loc[before], layers.make_features(changed).loc[before], equal_nan=True)

    torch.manual_seed(0)
    network = models.TCN().to(models.DEVICE)
    network.spread = 5.0
    assert np.allclose(models.predict(network, value).loc[before], models.predict(network, changed).loc[before],
                       equal_nan=True)


def test_tcn_uses_exactly_the_last_127_minutes():
    torch.manual_seed(0)
    x = torch.randn(1, models.PAST, requires_grad=True)
    models.TCN()(x).sum().backward()
    assert models.PAST == 1 + 2 * (1 + 2 + 4 + 8 + 16 + 32)
    assert x.grad[0, 0] != 0             # even the oldest minute matters
