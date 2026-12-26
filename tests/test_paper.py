"""Checks for the methods of the paper and for the shared measures, on small invented data."""
import numpy as np
import pandas as pd
import pytest
import torch

from senior import evaluate, paper


def test_ndcg_by_hand():
    assert evaluate.ndcg([9, 8, 7, 6], [False, True, False, True], 4) == pytest.approx(0.65, abs=0.005)
    assert evaluate.ndcg([9, 8, 7, 6], [True, True, False, False], 4) == 1
    assert evaluate.ndcg([9, 8, 7, 6], [False, False, False, True], 3) == 0


def test_ndcg_of_guessing_is_the_average_of_random_lists():
    relevant = np.arange(171) < 47
    rng = np.random.default_rng(0)
    tried = np.mean([evaluate.ndcg(rng.random(171), relevant) for _ in range(4000)])
    assert evaluate.ndcg_of_guessing(relevant) == pytest.approx(tried, abs=0.01)


def test_our_sensor_list_starts_with_the_blamed_part():
    sensors = ["platform", "store1-cpu", "store2-cpu", "store2-g1disk01-write"]
    score = evaluate.sensors_from_parts(["store2", "store1"], sensors)
    assert [sensors[i] for i in np.argsort(-score)] == ["store2-cpu", "store2-g1disk01-write", "store1-cpu", "platform"]


def test_gaps_are_filled_or_shown():
    values = pd.DataFrame({"a": [1.0, np.nan, 3.0], "b": [np.nan, 5.0, 5.0]})
    assert paper.fill(values).tolist() == [[1, 5], [1, 5], [3, 5]]
    x = paper.prepare(values, gaps=True)
    assert x.shape == (3, 4) and x[:, 2:].tolist() == [[0, 10], [10, 0], [0, 0]]


def test_filter_is_the_same_as_conv1d():
    conv, ours = torch.nn.Conv1d(5, 4, 3), paper.Filter(5, 4)
    ours.weigh.weight.data, ours.weigh.bias.data = conv.weight.data.flatten(1), conv.bias.data
    x = torch.randn(2, 5, 20)
    assert torch.allclose(conv(x), ours(x), atol=1e-5)


def test_flows_know_how_much_they_stretch_space():
    torch.manual_seed(0)
    flows = paper.Flows(4, 6).double()
    flows.w.data *= 50
    flows.u.data *= 50
    z = torch.randn(4).double()
    stretch = torch.autograd.functional.jacobian(lambda q: flows(q[None])[0][0], z)
    assert torch.linalg.slogdet(stretch)[1].item() == pytest.approx(flows(z[None])[1].item(), abs=1e-5)


@pytest.mark.parametrize("method", ["kmeans", "autoencoder", "cnn", "omni"])
def test_every_method_finds_an_obvious_problem(method, monkeypatch):
    monkeypatch.setattr(paper, "DEVICE", "cpu")
    monkeypatch.setitem(paper.ROUNDS, method, 3)
    rng = np.random.default_rng(0)
    healthy = [rng.normal(0, 1, (400, 6)).astype("float32") for _ in range(5)]
    broken = rng.normal(0, 1, (400, 6)).astype("float32")
    broken[250:280, 2] += 15
    if method == "kmeans":
        wrong = paper.kmeans_errors(broken)
    else:
        wrong = paper.errors(method, paper.train(method, healthy, seed=1)[0], broken)
    assert wrong.shape == broken.shape
    assert 245 <= wrong.mean(1).argmax() <= 285                     # the right time
    assert wrong[250:280].mean(0).argmax() == 2                     # the right sensor
