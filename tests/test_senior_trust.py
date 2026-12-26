"""Checks for the trust tests, on small invented data."""
import numpy as np
import pandas as pd
import pytest
import torch

from senior import grid, trust
from senior.data import DISKS, SERVERS


@pytest.fixture
def calm():
    rng = np.random.default_rng(0)
    data = {f"{s}-{d}-{k}": rng.lognormal(12, 0.1, 200) for k in ("disk_read_bytes", "disk_write_bytes") for s in SERVERS for d in DISKS}
    data |= {f"{s}-{k}": rng.lognormal(0, 0.1, 200) for k in ("latency_sent_milliseconds", "cpu_load_ratio") for s in SERVERS}
    return pd.DataFrame(data, pd.date_range("2026-01-01", periods=200, freq="min"))


def test_rename_moves_the_readings(calm):
    other = trust.rename(calm)
    assert list(other.columns) == list(calm.columns)
    assert (other["store2-cpu_load_ratio"] == calm["store1-cpu_load_ratio"]).all()
    assert (other["store2-g2disk02-disk_read_bytes"] == calm["store1-g1disk01-disk_read_bytes"]).all()
    assert trust.new_name("store3-g1disk02") == "store1-g2disk01"


def test_any_network_gives_the_renamed_answer(calm):
    torch.manual_seed(0)
    calm.loc[calm.index[100:], "store1-g1disk01-disk_read_bytes"] = np.nan
    servers, disks = grid.describe(calm)
    net = grid.Grid(servers.shape[1], disks.shape[1]).to(grid.DEVICE).eval()
    sizes = [np.ones((1, x.shape[1], 1), "float32") for x in (servers, disks)]
    before = trust.score_all({"n": (net, sizes)}, calm)["n"]
    after = trust.score_all({"n": (net, sizes)}, trust.rename(calm))["n"]
    order = [grid.PARTS.index(trust.new_name(p)) for p in grid.PARTS]
    assert np.allclose(after[order], before, atol=1e-3)


def test_repair_keeps_the_own_level_and_touches_nothing_else(calm):
    calm["store1-cpu_load_ratio"] *= 5                                  # server 1 is always busier
    start, end = calm.index[100], calm.index[149]
    calm.loc[start:end, "store1-cpu_load_ratio"] = np.nan
    fixed = trust.repair(calm, "store1", "store2", start, end)
    ratio = fixed.loc[start:end, "store1-cpu_load_ratio"].median() / calm["store2-cpu_load_ratio"].median()
    assert 4.5 < ratio < 5.5
    pd.testing.assert_frame_equal(fixed.drop(columns=[c for c in calm if c.startswith("store1-")]),
                                  calm.drop(columns=[c for c in calm if c.startswith("store1-")]))
    outside = (calm.index < start) | (calm.index > end)
    pd.testing.assert_frame_equal(fixed[outside], calm[outside])


def test_the_healthy_twin_is_never_a_broken_one(calm):
    span = calm.index[0], calm.index[-1]
    assert trust.healthy_twin(calm, "store1", {"store1", "store2"}, *span) == "store3"
    assert trust.healthy_twin(calm, "store1-g1disk01", {"store2"}, *span) == "store3-g1disk01"
    assert trust.healthy_twin(calm, "store1", {"store2", "store3"}, *span) is None


def test_rare_by_hand():
    assert trust.rare(5, [1, 2, 3, 6]) == 40 and trust.rare(9, [1, 2, 3, 6]) == 20       # (1 + 1) / 5 and (1 + 0) / 5


def test_a_clear_lead_is_learned_from_the_other_parts():
    leads = pd.DataFrame({"part": list("1112222"), "lead": [9, 1, 4, 8, 6, 3, 2], "right": [True, False, True, True, True, False, False]})
    clear = trust.clear_lead(leads)
    assert clear[leads["part"] == "1"].tolist() == [True, False, False]          # part 2 says: 6 or more
    assert clear[leads["part"] == "2"].tolist() == [True, True, False, False]    # part 1 says: 4 or more
