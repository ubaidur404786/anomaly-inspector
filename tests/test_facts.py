"""Checks for the facts, the report and its checker, on small invented data."""
import numpy as np
import pandas as pd
import pytest

from senior import facts, writer
from senior.data import DISKS, SERVERS

T0 = pd.Timestamp("2026-01-01 09:00")


def problem(part="store2", start=60, minutes=30, kind="program", sure="sure", proof=0.7):
    first = T0 + pd.Timedelta(minutes=start)
    return {"part": part, "start": first, "end": first + pd.Timedelta(minutes=minutes - 1), "kind": kind, "sure": sure, "proof": proof}


@pytest.fixture
def calm():
    rng = np.random.default_rng(0)
    data = {f"{s}-{d}-{k}": rng.lognormal(16, 0.02, 400) for k in ("disk_read_bytes", "disk_write_bytes", "disk_io_time_seconds")
            for s in SERVERS for d in DISKS}
    data |= {f"{s}-latency_sent_milliseconds": rng.lognormal(0, 0.02, 400) for s in SERVERS}
    data |= {"s3_throughput_out_bytes": rng.lognormal(16, 0.02, 400), "s3_errors_5xx": np.zeros(400)}
    return pd.DataFrame(data, pd.date_range(T0, periods=400, freq="min"))


@pytest.fixture
def card(calm):
    calm.loc[calm.index[60:90], "s3_throughput_out_bytes"] *= 0.6
    usual = {n: {"downloads": -0.2, "errors": 0} for n in facts.LENGTHS}
    return facts.make_card("x", calm, [problem(), problem("store3", 200, 10, "slow", "probably", 9.43)], usual)


def test_writing_is_compared_with_the_usual_ratio(calm):
    start, end = calm.index[200], calm.index[240]
    disks = [f"store1-{d}-disk_write_bytes" for d in DISKS]
    calm[disks] *= 1.2                                                    # always a little busier: that is normal
    assert facts.writing(calm, "store1", start, end) == pytest.approx(1, abs=0.02)
    calm.loc[start:end, disks] *= 0.7
    assert facts.writing(calm, "store1", start, end) == pytest.approx(0.7, abs=0.02)


def test_pattern_and_severity():
    assert facts.pattern_of([problem()]) == "Single"
    assert facts.pattern_of([problem(), problem("store1", 63)]) == "Simultaneous"
    assert facts.pattern_of([problem(), problem("store1", 80)]) == "Asynchronous"
    assert facts.pattern_of([problem(kind="slow")]) == "Degradation"
    assert facts.pattern_of([]) == "None"


def test_silent_disk_is_found_without_a_network(calm):
    calm.loc[calm.index[100:130], [c for c in calm if c.startswith("store1-g1disk01")]] = np.nan
    found = facts.silent_parts(facts.peers.silence(calm))
    assert [(p["part"], p["start"], p["end"]) for p in found] == [("store1-g1disk01", calm.index[100], calm.index[129])]


def test_card_says_what_customers_feel(card):
    assert card["customers"]["clear"] and card["customers"]["downloads"] == pytest.approx(-0.4, abs=0.02)
    assert card["pattern"] == "Asynchronous"


def test_the_template_has_no_mistake(card):
    text = facts.template(card)
    assert writer.wrong(text, card) == [] and writer.missing(text, card) == []


@pytest.mark.parametrize("old, new", [("Server 2", "Server 1"), ("10:00", "11:00"), ("30 minutes", "35 minutes"), ("30% less", "31% less"),
                                      ("9.4 times", "4.9 times"), ("Severity: high", "Severity: low"), ("Downloads fell by 40%", "Downloads fell by 90%"),
                                      ("Downloads fell by 40%", "Downloads stayed in the normal range"), ("10:00", "12:20")])
def test_the_checker_finds_a_changed_fact(card, old, new):
    text = facts.template(card)
    assert old in text
    assert writer.wrong(text.replace(old, new), card)


def test_no_problem_is_never_a_problem():
    calm_card = {"id": "x", "type": "normal", "pattern": "None", "severity": "None", "day": "2026-01-01", "problems": []}
    assert writer.wrong(facts.template(calm_card), calm_card) == []
    assert writer.wrong("Server 1 was cut off.", calm_card)


def test_our_own_sentences_pass_in_both_ways():
    rng = np.random.default_rng(1)
    for _ in range(60):
        invented = writer.invent_card(rng)
        for ask in writer.ASK:
            for way in ("values", "blanks"):
                text = writer.fill(writer.answer(invented, ask, rng, way), invented)
                assert writer.mistakes(text, invented, ask) == [], (ask, text)


def test_a_blank_that_does_not_exist_is_a_mistake(card):
    assert writer.wrong(writer.fill("The problem is in {part 7}.", card), card)
