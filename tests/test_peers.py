"""Checks for the simple inspector, on a small invented system."""
import numpy as np
import pandas as pd
import pytest

from senior import peers
from senior.data import DISKS, SERVERS

LIMITS = {"writes": 0.77, "response": 9.0, "slower": 2.0}


@pytest.fixture
def calm():
    """Three healthy servers for five hours, one reading per minute."""
    rng = np.random.default_rng(0)
    time = pd.date_range("2026-01-01", periods=300, freq="min")
    data = {}
    for s in SERVERS:
        for d in DISKS:
            for k in peers.ACTIVITY:
                data[f"{s}-{d}-{k}"] = 100_000 * rng.lognormal(0, 0.05, 300)
        data[f"{s}-latency_sent_milliseconds"] = rng.lognormal(0, 0.05, 300)
        data[f"{s}-cpu_usage_ratio"] = 0.5
    return pd.DataFrame(data, time)


def test_calm_system_gives_no_alarm(calm):
    assert peers.inspect(calm, LIMITS).empty


def test_silent_disk_is_named(calm):
    calm.loc[calm.index[100:130], [c for c in calm if c.startswith("store2-g1disk02")]] = np.nan
    found = peers.inspect(calm, LIMITS)
    assert list(found["part"]) == ["store2-g1disk02"]
    assert (found["start"][0], found["end"][0]) == (calm.index[100], calm.index[129])
    assert peers.inspect(calm.ffill(), LIMITS).empty                       # filling the gap deletes the evidence


def test_silent_server_is_named_but_a_full_gap_is_not(calm):
    own = [c for c in calm if c.startswith("store3-")]
    cut_off = calm.copy()
    cut_off.loc[calm.index[100:110], own] = np.nan
    assert list(peers.inspect(cut_off, LIMITS)["part"]) == ["store3"]      # and not its disks one by one
    calm.iloc[100:110] = np.nan
    assert peers.inspect(calm, LIMITS).empty                               # everything is silent: we know nothing


def test_server_that_writes_less_is_named(calm):
    calm.loc[calm.index[100:160], [f"store1-{d}-disk_write_bytes" for d in DISKS]] *= 0.4
    found = peers.inspect(calm, LIMITS)
    assert list(found["part"]) == ["store1"] and found["rule"][0] == "writes"
    assert peers.rank_parts(calm, calm.index[100], calm.index[159], LIMITS)["part"][0] == "store1"


@pytest.mark.parametrize("lost", [0.0, 0.3])
def test_slow_network_blames_the_slowest_also_when_answers_are_lost(calm, lost):
    columns = [f"{s}-latency_sent_milliseconds" for s in SERVERS]
    calm.loc[calm.index[100:200], columns] *= 60
    if lost:                                                               # equal averages, but answers are missing
        calm.loc[calm.index[100:200:3], columns[1]] = np.nan
    else:
        calm.loc[calm.index[100:200], columns[1]] *= 2
    found = peers.inspect(calm, LIMITS)
    assert list(found["part"]) == ["store2"] and found["rule"][0] == "response"


def test_twins_by_hand(calm):
    for s, level in zip(SERVERS, (100, 104, 62)):
        calm[[f"{s}-{d}-disk_write_bytes" for d in DISKS]] = level * 1e9
    assert np.allclose(peers.writes_against_twins(calm).iloc[-1], [1.25, 1.32, 0.61], atol=0.01)


def test_check_counts_hits_and_false_alarms():
    t = pd.date_range("2026-01-01", periods=300, freq="min")
    truth = pd.DataFrame({"part": ["store1"], "start": [t[100]], "end": [t[120]]})
    found = pd.DataFrame({"part": ["store1", "store2"], "rule": "writes", "start": [t[105], t[200]],
                          "end": [t[125], t[210]], "value": 0.5})
    hits, wrong = peers.check(found, truth)
    assert hits["right_part"].all() and hits["minutes_late"][0] == 5
    assert list(wrong["part"]) == ["store2"]
