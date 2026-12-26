"""Checks for the tiny writer that need no download and no graphics card."""
import numpy as np
import pytest

from senior import writer


def test_test_questions_are_never_training_questions():
    for lessons, unseen in writer.ASK.values():
        assert len(unseen) == 3 and not set(lessons) & set(unseen)


def test_invented_cards_have_the_same_fields_as_real_cards():
    rng = np.random.default_rng(3)
    cards = [writer.invent_card(rng) for _ in range(100)]
    broken = [c for c in cards if c["problems"]]
    assert broken and len(broken) < 100
    for c in broken:
        assert {"type", "pattern", "severity", "day", "problems", "customers"} <= set(c)
        assert all({"part", "kind", "sure", "start", "end", "minutes"} <= set(p) for p in c["problems"])


def test_the_model_never_sees_a_value_that_it_should_leave_blank():
    rng = np.random.default_rng(4)
    card = next(c for c in iter(lambda: writer.invent_card(rng), None) if c["problems"])
    assert "{start 1}" in writer.card_text(card, "blanks") and "{start 1}" not in writer.card_text(card, "values")
    text = writer.answer(card, "report", rng, "blanks")
    assert "{" in text and "{" not in writer.fill(text, card)


@pytest.mark.parametrize("text", [writer.UNKNOWN, writer.ONLY_FACTS])
def test_a_refusal_is_no_answer_to_a_real_question(text):
    rng = np.random.default_rng(5)
    card = next(c for c in iter(lambda: writer.invent_card(rng), None) if c["problems"])
    assert writer.mistakes(text, card, "report")


def test_question_reader_knows_its_lessons():
    reader = writer.question_reader()
    pairs = [(q, ask) for ask, (lessons, _) in writer.ASK.items() for q in lessons]
    assert np.mean(reader.predict([q for q, _ in pairs]) == [a for _, a in pairs]) > 0.95


def test_only_words_of_our_own_sentences_are_shown():
    rng = np.random.default_rng(6)
    card = next(c for c in iter(lambda: writer.invent_card(rng), None) if c["problems"])
    assert writer.safe(writer.answer(card, "report"), card)
    assert not writer.safe("This is an emergency.", card)
    assert not writer.safe("A hacker did this.", card)


def test_a_sure_report_may_not_sound_unsure():
    rng = np.random.default_rng(7)
    card = next(c for c in iter(lambda: writer.invent_card(rng), None) if c["problems"] and {p["sure"] for p in c["problems"]} == {"sure"})
    assert writer.wrong("The signs are weak, so please check this by hand.", card)
    assert writer.wrong("This is probably right.", card)
