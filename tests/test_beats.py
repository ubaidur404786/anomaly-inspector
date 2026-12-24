"""Hand calculations and fairness rules for the heartbeat layers."""
import numpy as np
import pandas as pd
import pytest
import torch

from src import beats, models
from src.evaluate import choose_beat_limit, count_beats


def test_shape_distance_by_hand():
    assert np.linalg.norm(np.array([0, 1, 0, -1]) - np.array([0, 1, 1, 0])) == pytest.approx(1.414, abs=0.001)


def test_same_scale_ignores_the_size():
    small, big = beats.same_scale(np.array([[0.0, 1, 0, -1], [0, 2, 0, -2]]))
    assert np.allclose(small, big)


def test_layer2_never_compares_a_beat_with_itself():
    shapes = np.array([[0.0, 1, 0, -1], [0, 1, 0.1, -1], [1, 0, -1, 0]])
    distance, closest = beats.layer2(shapes, np.array([True, True, False]))
    assert closest[0] == 1 and closest[1] == 0 and distance[0] > 0
    assert distance[2] > distance[0]


def test_early_beats_are_strange_and_late_beats_are_not():
    facts = pd.DataFrame({"interval": [1.0, 1.1, 0.9, 1.0, 0.5, 1.6]})
    parts = beats.layer1_parts(facts, np.array([True] * 4 + [False] * 2))
    assert parts["interval"][4] > 1 and parts["interval"][5] < 0


def test_count_and_limit():
    score, abnormal = np.array([1.0, 2, 3, 9, 10]), np.array([0, 0, 0, 1, 1])
    assert choose_beat_limit(score, abnormal) == pytest.approx(6.0)
    result = count_beats(score > 2.5, abnormal)
    assert (result["caught"], result["false alarms"], round(result["F1"], 2)) == (2, 1, 0.8)


def test_redraw_error_by_hand():
    assert np.mean((np.array([1, 2, 3]) - [1.1, 1.9, 3.0]) ** 2) == pytest.approx(0.007, abs=0.0005)
    assert np.mean((np.array([1, 9, 3]) - [1.1, 2.2, 3.0]) ** 2) == pytest.approx(15.4, abs=0.05)


def test_networks_return_a_beat_of_the_same_length():
    x = torch.randn(2, models.BEAT)
    assert beats.BEFORE + beats.AFTER == models.BEAT
    assert models.DenseAutoencoder()(x).shape == models.ConvAutoencoder()(x).shape == x.shape


def test_test_beats_change_nothing_before_them():
    """Scores and limits of the first 60% must be the same with or without the test part."""
    _, table, shapes = beats.load_beats("medium")
    early = (table["part"] != "test").to_numpy()
    learn = beats.is_learn(table)
    whole = beats.layer1_parts(beats.make_facts(table, shapes), learn)[early]
    cut = beats.layer1_parts(beats.make_facts(table[early], shapes[early]), learn[early])
    assert np.allclose(whole, cut)
    assert np.allclose(beats.layer2(shapes, learn)[0][early], beats.layer2(shapes[early], learn[early])[0])


def test_reason_shares_point_to_the_changed_part():
    from src.explain import part_reasons
    rng = np.random.default_rng(0)
    shapes = rng.normal(0, 0.1, (200, models.BEAT))
    trained = beats.fit_layer3(shapes, np.ones(200, bool))
    strange = shapes[0].copy()
    strange[150:190] += 5                 # inside the main spike
    reasons = part_reasons(trained, strange)
    assert reasons.index[-1] == "the main spike" and reasons.sum() == pytest.approx(1)
