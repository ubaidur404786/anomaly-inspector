"""The final test must be fair: nothing learns from the locked part, and nothing changes after the rules are written."""
import json

import pandas as pd
import pytest

from senior import data, final, train

pytestmark = pytest.mark.skipif(not (data.READY / "sensors.txt").exists(), reason="the data is not here")


def test_the_locked_part_is_closed_outside_opened():
    name = data.catalog().query("part == 'locked'").index[0]
    with pytest.raises(PermissionError):
        data.load(name)
    with data.opened():
        assert len(data.load(name).values)
    with pytest.raises(PermissionError):
        data.load(name)


def test_it_closes_again_after_an_error():
    with pytest.raises(ValueError):
        with data.opened():
            raise ValueError
    assert not data._opened


@pytest.mark.parametrize("held", ["locked", "5"])
def test_nothing_is_learned_from_the_tested_part(held):
    learn, test = final.split(held)
    assert not set(learn.index) & set(test.index)
    assert not set(learn["experiment"]) & set(test["experiment"])
    assert "locked" not in set(learn["part"])


def test_a_changed_file_keeps_the_door_closed(monkeypatch, tmp_path):
    rules = tmp_path / "rules.json"
    rules.write_text(json.dumps({"fingerprints": {"senior/facts.py": "old"}}))
    monkeypatch.setattr(final, "RULES", rules)
    monkeypatch.setattr(final, "fingerprints", lambda: {"senior/facts.py": "new"})
    monkeypatch.setattr(final, "test_all", lambda *a: pytest.fail("the locked part was opened"))
    with pytest.raises(RuntimeError):
        final.open_locked()


def test_the_rules_are_written_only_once(monkeypatch, tmp_path):
    (tmp_path / "rules.json").write_text("{}")
    monkeypatch.setattr(final, "RULES", tmp_path / "rules.json")
    with pytest.raises(FileExistsError):
        final.write_rules()


def test_tables_are_compared_with_a_small_tolerance():
    assert train.close("a,b\nx,0.920\n", "a,b\nx,0.921\n")
    assert not train.close("a,b\nx,0.92\n", "a,b\nx,0.80\n")
    assert not train.close("a,b\nx,1\n", "a,b\ny,1\n")
    assert not train.close("a,b\nx,1\n", "a,b\nx,1\ny,2\n")
