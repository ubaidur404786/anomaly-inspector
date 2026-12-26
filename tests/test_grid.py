"""Checks for SEA-Net on a grid, on small invented data."""
import numpy as np
import pandas as pd
import pytest
import torch

from senior import evaluate, grid
from senior.data import DISKS, SERVERS


@pytest.fixture
def calm():
    """Three healthy servers with four disks each, 200 minutes."""
    rng = np.random.default_rng(0)
    data = {f"{s}-{d}-{k}": rng.lognormal(12, 0.1, 200) for k in ("disk_read_bytes", "disk_write_bytes") for s in SERVERS for d in DISKS}
    data |= {f"{s}-{k}": rng.lognormal(0, 0.1, 200) for k in ("latency_sent_milliseconds", "cpu_load_ratio") for s in SERVERS}
    return pd.DataFrame(data, pd.date_range("2026-01-01", periods=200, freq="min"))


def view(x, part, number):
    return x[part].reshape(-1, 3, x.shape[-1])[:, number]


def test_the_judge_by_hand():
    minutes = torch.tensor([[0.1, 0.2, 0.1, 0.1], [0.2, 3.0, 2.6, 0.3], [0.1, 0.4, 0.3, 0.1]])
    assert torch.allclose(grid.highest(minutes, 2), torch.tensor([0.15, 2.80, 0.35]))
    assert np.allclose(evaluate.highest(minutes.numpy(), 2), [0.15, 2.80, 0.35])


def test_input_has_a_place_for_every_part(calm):
    servers, disks = grid.describe(calm)
    assert servers.shape == (3, 4 * 3, 200) and disks.shape == (12, 2 * 3, 200)      # 2 own sensors + 2 averages of disks
    assert np.isfinite(servers).all() and np.isfinite(disks).all()


def test_a_change_shows_against_twins_and_past(calm):
    calm.loc[calm.index[100:], "store2-latency_sent_milliseconds"] *= 10
    servers, _ = grid.describe(calm)
    late = [view(servers, s, 0)[0, 100:140].mean() for s in range(3)]
    assert late[1] > 1.5 and late[0] < -0.7 and late[2] < -0.7                       # its twins look faster now
    assert view(servers, 1, 1)[0, 100:140].mean() > 1.5 and abs(view(servers, 0, 1)[0, 100:140].mean()) < 0.1


def test_when_all_change_together_the_twins_view_stays_calm(calm):
    calm.loc[calm.index[100:], [f"{s}-latency_sent_milliseconds" for s in SERVERS]] *= 10
    servers, _ = grid.describe(calm)
    assert abs(view(servers, 0, 0)[0, 100:140].mean()) < 0.1 and view(servers, 0, 1)[0, 100:140].mean() > 1.5


def test_missing_is_compared_with_the_neighbours(calm):
    one_disk, one_server, everything = calm.copy(), calm.copy(), calm.copy()
    one_disk.loc[calm.index[100:], [c for c in calm if c.startswith("store1-g1disk01")]] = np.nan
    one_server.loc[calm.index[100:], [c for c in calm if c.startswith("store1")]] = np.nan
    everything.iloc[100:] = np.nan
    servers, disks = grid.describe(one_disk)
    assert (view(disks, 0, 2)[:, 100:] == 1).all() and (view(disks, 1, 2) == 0).all() and (view(servers, 0, 2) == 0).all()
    servers, disks = grid.describe(one_server)
    assert (view(servers, 0, 2)[:, 100:] == 1).all() and (view(disks, 0, 2) == 0).all()      # the server is silent, not its disks
    servers, disks = grid.describe(everything)
    assert (view(servers, 0, 2) == 0).all() and (view(disks, 0, 2) == 0).all()               # nobody reports: we know nothing


def test_nothing_uses_the_future(calm):
    changed = calm.copy()
    changed.iloc[150:] *= 7
    a, b = grid.describe(calm), grid.describe(changed)
    assert np.allclose(a[0][..., :150], b[0][..., :150]) and np.allclose(a[1][..., :150], b[1][..., :150])
    for past_only in (True, False):
        net = grid.Grid(12, 6, past_only=past_only).eval()
        x, y = ([torch.from_numpy(v)[None] for v in both] for both in (a, b))
        same = torch.allclose(net(*x)[..., :150], net(*y)[..., :150], atol=1e-5)
        assert same == past_only


def test_answer_moves_with_the_part(calm):
    servers, disks = (torch.from_numpy(v)[None] for v in grid.describe(calm))
    net, swap = grid.Grid(12, 6).eval(), [1, 0, 2]
    assert torch.allclose(net(servers, disks)[:, swap], net(servers[:, swap], disks)[:, :3], atol=1e-5)


def test_tickets_hold_the_event():
    rng = np.random.default_rng(0)
    for first, after in [(5, 15), (300, 420), (300, 700), (980, 1000)]:
        for _ in range(50):
            (start, stop), = grid.tickets([(first, after)], 1000, rng)
            assert start <= first and stop >= after and stop - start >= min(grid.TICKET, 1000 - start)


def test_invented_failure_changes_the_named_part_most():
    rng = np.random.default_rng(0)
    for _ in range(100):
        servers, disks = torch.zeros(3, 12, 400), torch.zeros(12, 6, 400)
        part, first, after = grid.invent(servers, disks, rng)
        assert 0 <= part < 15 and 0 < after - first <= 300 and after <= 400
        where = servers if part < 3 else disks
        change = where[:, [i for i in range(where.shape[1]) if i % 3 != 1], first:after].abs().sum((1, 2))      # not "own past"
        assert change.argmax() == (part if part < 3 else part - 3)


@pytest.mark.parametrize("level", ["B+", "C"])
def test_network_learns_time_and_place(level, monkeypatch):
    monkeypatch.setattr(grid, "DEVICE", "cpu")
    rng, box = np.random.default_rng(0), {}
    for n in range(12):
        servers, disks = (torch.from_numpy(rng.normal(0, 0.5, s).astype("float32")) for s in ((3, 6, 360), (12, 6, 360)))
        truth, happened = torch.zeros(15, 360), []
        if n % 2:
            part, first = n % 3, 150 + 5 * n
            servers[part, [0, 1], first:first + 30] += 4
            truth[part, first:first + 30], happened = 1, [(first, first + 30)]
        box[n] = {"servers": servers, "disks": disks, "truth": truth, "happened": happened}
    net = grid.learn(level, box, list(range(10)), seed=1, rounds=30, batch=4)
    answer = grid.score(net, box[11])
    part, minute = np.unravel_index(answer.argmax(), answer.shape)
    assert part == 11 % 3 and 205 <= minute <= 240
