"""Fairness rules and small checks for the many-patients part (S5)."""
import numpy as np
import pandas as pd
import torch

from src import patients as P


def make_beats(seconds, abnormal, unclear=None):
    unclear = [False] * len(seconds) if unclear is None else unclear
    return pd.DataFrame({"second": seconds, "abnormal": abnormal, "unclear": unclear})


def test_no_patient_is_on_two_sides():
    groups = [set(P.LEARN), set(P.CHOOSE), set(P.TEST)]
    assert sum(len(g) for g in groups) == len(set.union(*groups)) == 44
    assert {201, 202} <= groups[0]                       # the same person
    assert not {102, 104, 107, 217} & set.union(*groups) # pacemakers


def test_window_labels():
    beats = make_beats([1.0, 6.0, 7.0, 12.0], [False, False, True, False], [False, False, False, True])
    table = P.window_table(beats, 15)
    assert table["abnormal"].tolist() == [False, True, False]
    assert table["clear"].tolist() == [True, True, False]


def test_nearest_beat():
    beats = make_beats([1.0, 2.0, 4.0], [False, True, False])
    assert P.nearest_beat(beats, np.array([0.0, 1.4, 1.6, 2.9, 3.1, 9.0])).tolist() == [0, 0, 1, 1, 2, 2]


def test_training_windows_never_have_an_abnormal_beat_on_the_edge():
    signal = np.sin(np.arange(P.RATE * 60) / 9)
    beats = make_beats(np.arange(1.0, 60), np.arange(59) == 29)
    starts = []
    original = P.cut
    P.cut = lambda s, kept: starts.extend(kept) or original(s, kept)
    try:
        _, labels = P.random_windows([(None, signal, beats)], np.random.default_rng(0))
    finally:
        P.cut = original
    starts, bad = np.array(starts), 30.0
    assert (np.abs(starts - bad) > 0.3).all() and (np.abs(starts + P.SECONDS - bad) > 0.3).all()
    assert (labels.cpu().numpy() == ((starts < bad) & (bad < starts + P.SECONDS))).all()


def test_same_size_ignores_height_and_drift():
    x = torch.randn(2, 900)
    assert torch.allclose(P.same_size(x), P.same_size(3 * x + 5), atol=1e-4)


def test_marked_moments_are_the_whole_decision():
    from src.explain import top_moments
    from src.seanet import SEANet
    model = SEANet(n_classes=1, max_len=900).eval()
    window, moments = model(torch.randn(1, 1, 900))
    moments = moments[0, 0].detach().numpy()
    assert np.isclose(moments[top_moments(moments)].mean(), window.item(), atol=1e-5)
