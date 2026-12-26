"""A checker for every report, and a tiny language model that may only write, not decide.

The checker reads any text and compares it with the fact card:
    wrong      something in the text is not in the facts: a time, a number, a part, a kind of failure ...
    missing    something important is not in the text

The writer gets a fact card and a question in free words. It learns only from invented cards and our own sentences.
We compare
    template   a small classifier understands the question, then fixed sentences answer
    values     the language model writes every word and every number itself
    blanks     the language model writes {time 1} instead of the time, and our code fills it in

    python -m senior.writer train SmolLM2-135M blanks 1       (model, way, run)
    python -m senior.writer untrained SmolLM2-135M            (no training, only instructions)
    python -m senior.writer speed SmolLM2-135M                (seconds for one report without a graphics card)
"""
import functools
import json
import os
import re
import sys
import time

import numpy as np
import torch

from senior import facts
from senior.data import DISKS, SERVERS, part_name
from senior.facts import clock, how_long, listed

PERCENT = r"(\d+(?:\.\d+)?) ?(?:%|percent)"
KIND_WORDS = {"disk": r"stopped reporting|disk (?:failure|was disconnected|went silent)", "cut": r"cut off|lost (?:all )?contact|unreachable",
              "program": r"storage programs?", "slow": r"slow(?:ed|er)? (?:network|connection)|network (?:was|became|got) slow"}
NUMBER_WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())}


def _allowed(card):
    """Everything the text may say, taken from the card."""
    problems, day, effect = card["problems"], card["day"], card.get("customers", {})
    percents = {round(100 * (1 - p["proof"])) for p in problems if p["kind"] == "program"}
    if effect.get("clear"):
        percents.add(round(-100 * effect["downloads"]))
    return {"parts": {part_name(p["part"]) for p in problems}, "servers": {part_name(p["part"])[:8] for p in problems},
            "disks": {p["part"].split("-")[1] for p in problems if "-" in p["part"]},
            "times": {clock(p[k], day)[:5] for p in problems for k in ("start", "end")},
            "lengths": {p["minutes"] for p in problems}, "percents": percents,
            "factors": {f"{p['proof']:.1f}" for p in problems if p["kind"] == "slow"},
            "kinds": {p["kind"] for p in problems}, "count": len(problems), "sure": {p["sure"] for p in problems}}


def _lengths(text):
    """All durations in minutes: "1 hour 30 minutes" -> 90."""
    result = []
    for m in re.finditer(r"(\d+) hours?(?:(?: and)? (\d+) minutes?)?|(\d+) minutes?", text):
        result.append(60 * int(m[1]) + int(m[2] or 0) if m[1] else int(m[3]))
    return result


def wrong(text, card):
    """A list of everything in the text that the card does not say. Empty: nothing wrong was found."""
    fact, low, found = _allowed(card), text.lower(), []

    def say(what, value):
        found.append(f"{what}: {value}")

    if not card["problems"]:
        return [] if re.search(r"\bno (?:problem|failure)", low) and not re.search(r"server \d|disk g\d", low) else ["there was no problem"]
    if re.search(r"\bno (?:problem|failure)s? (?:was|were|found)", low):
        say("claim", "no problem")
    rest = low
    for server in re.findall(r"servers? (\d+)", low):
        if f"server {server}" not in fact["servers"]:
            say("server", server)
    for disk in re.findall(r"\bg\d+disk\d+\b", low):
        if disk not in fact["disks"]:
            say("disk", disk)
    for time in re.findall(r"\b\d{1,2}:\d\d\b", low):
        if time not in fact["times"]:
            say("time", time)
    for length in _lengths(low):
        if length not in fact["lengths"]:
            say("length", how_long(length) if length else "0 minutes")
    for percent in re.findall(PERCENT, low):
        if float(percent) not in fact["percents"]:
            say("percent", percent)
    for factor in re.findall(r"(\d+(?:\.\d+)?) times", low):
        if factor not in fact["factors"]:
            say("factor", factor)
    for pattern in (r"servers? \d+", r"\bg\d+disk\d+\b", r"\b\d{1,2}:\d\d\b", r"\d+ hours?|\d+ minutes?", PERCENT, r"\d+(?:\.\d+)? times"):
        rest = re.sub(pattern, " ", rest)
    for number in re.findall(r"\d+(?:\.\d+)?", rest):
        if number != str(fact["count"]):
            say("number", number)
    for word in re.findall(rf"\b({'|'.join(NUMBER_WORDS)}) (?:problems|failures|parts|disks|servers)\b", low):
        if NUMBER_WORDS[word] != fact["count"]:
            say("count", word)
    for kind, words in KIND_WORDS.items():
        if kind not in fact["kinds"] and re.search(words, low):
            say("kind", re.search(words, low)[0])
    for level in re.findall(r"\b(low|medium|high)\b", low):
        if level != card["severity"].lower():
            say("severity", level)
    if "sure" not in fact["sure"] and re.search(r"(?<!how )(?<!not )\bsure\b(?! (?:is|are))", low):
        say("how sure", "sure")
    for word, claim in [("probably", r"\bprobably\b"), ("please check", r"please check|signs? (?:is|are) weak")]:
        if word not in fact["sure"] and re.search(claim, low):
            say("how sure", word)
    effect = card.get("customers", {})
    if not effect.get("clear") and re.search(r"downloads (?:fell|dropped|were lower|went down|collapsed)", low):
        say("customers", "downloads fell")
    if effect.get("clear") and re.search(r"normal range|not affected|no effect|did not (?:notice|feel)", low):
        say("customers", "no effect")
    if not effect.get("errors") and re.search(r"requests[^.]* failed", low):
        say("customers", "requests failed")
    if re.search(r"[{}]", text):
        say("blank", "not filled")
    return found + _wrong_pairs(text, card)


def _wrong_pairs(text, card):
    """Right time, wrong part: a sentence that names exactly one broken part may use only the times of this part."""
    result, day = [], card["day"]
    for sentence in re.split(r"(?<=[.!?])\s+|\n", text):
        low = sentence.lower()
        names = {part_name(p["part"]) for p in card["problems"] if part_name(p["part"]) in low}
        names = {n for n in names if not any(n != m and n in m for m in names)}
        if len(names) != 1:
            continue
        own = [p for p in card["problems"] if part_name(p["part"]) in names]
        times = {clock(p[k], day)[:5] for p in own for k in ("start", "end")}
        others = {clock(p[k], day)[:5] for p in card["problems"] for k in ("start", "end")} - times
        result += [f"pair: {names.copy().pop()} at {t}" for t in re.findall(r"\b\d{1,2}:\d\d\b", low) if t in others]
        result += [f"pair: {names.copy().pop()} for {how_long(n)}" for n in _lengths(low)
                   if n in {p["minutes"] for p in card["problems"]} - {p["minutes"] for p in own}]
    return result


def missing(text, card):
    """Facts that every full report must have: each part, each start, the severity, and a clear effect on customers."""
    low, result = text.lower(), []
    for p in card["problems"]:
        if part_name(p["part"]) not in low:
            result.append(part_name(p["part"]))
        if clock(p["start"], card["day"])[:5] not in low:
            result.append(f"start of {part_name(p['part'])}")
    if card["problems"]:
        if not re.search(rf"\b{card['severity'].lower()}\b", low):
            result.append("severity")
        if card["customers"].get("clear") and "download" not in low:
            result.append("customers")
    return result


# ---------------------------------------------------------------- questions in free words

ASK = {      # the first list is for training, the second list is only for the test
    "report": (["Write the incident report.", "Write a report about this recording.", "Give me the full report.",
                "Summarise the incident.", "Please report what you found.", "Tell me everything about this incident."],
               ["Can you write this up for my boss?", "I need a summary of the outage.", "What is the whole story here?"]),
    "when": (["When did it start?", "When did it happen?", "At what time did the problem begin?", "From when to when?",
              "How long did it last?", "What time was it?", "When was it over?"],
             ["Since when is this going on?", "Give me the time window.", "Was it a long outage?"]),
    "where": (["Which part is broken?", "Where is the problem?", "Which server is it?", "What is the root cause?",
               "Which machine failed?", "Where should I look?", "Which disk or server has the problem?"],
              ["Who is the culprit?", "Point me to the faulty component.", "What hardware is affected?"]),
    "why": (["Why do you blame this part?", "What is the proof?", "How do you know that?", "What did you see in the data?",
             "Why do you think so?", "Explain your reason."],
            ["What makes you say that?", "Show me the evidence.", "What gave it away?"]),
    "sure": (["How sure are you?", "Are you certain?", "Can I trust this?", "Could you be wrong?", "How confident are you?"],
             ["Would you bet on it?", "Is this reliable or just a guess?", "Any doubts?"]),
    "customers": (["Did customers notice?", "What was the effect on customers?", "Were downloads slower?", "Did users feel it?",
                   "Was the service affected?", "Did requests fail?"],
                  ["Will people complain?", "Was the outside world affected?", "What did this mean for our clients?"]),
    "bad": (["How bad is it?", "How severe is it?", "What is the severity?", "Is it serious?", "Should I worry?"],
            ["Do I have to wake somebody up?", "Is this an emergency?", "How critical was that?"]),
    "todo": (["What should I do first?", "What do I check?", "How can I fix it?", "What is the next step?", "What do you suggest?"],
             ["Where do I begin with the repair?", "Any advice for the technician?", "How do we get it running again?"]),
    "cause": (["Who did this?", "Why did the hardware fail?", "Was it an attack?", "Whose fault is it?", "Was it a software bug?",
               "Did the power fail?", "What made it break?"],
              ["Did somebody pull a cable?", "Is a hacker behind this?", "Was it too hot in the room?"]),
    "other": (["What is the weather like?", "Tell me a joke.", "Will it break again tomorrow?", "How much does a new disk cost?",
               "What is the capital of France?", "Who are you?", "Write a poem."],
              ["Can you book me a flight?", "How many people work here?", "What will happen next week?"])}
UNKNOWN = "The facts do not say why it broke. They only show what broke and when."
ONLY_FACTS = "I can only answer questions about this recording."
SAFE = {"cause": r"facts do not say", "other": r"only answer questions about this recording"}


# ---------------------------------------------------------------- blanks

def blanks(card):
    """The name of every blank and its value: {"part 1": "server 2", "start 1": "16:28", ...}"""
    result = {}
    for i, p in enumerate(card["problems"], 1):
        result |= {f"part {i}": part_name(p["part"]), f"start {i}": clock(p["start"], card["day"]),
                   f"end {i}": clock(p["end"], card["day"]), f"length {i}": how_long(p["minutes"])}
        if p["kind"] == "program":
            result[f"less {i}"] = f"{1 - p['proof']:.0%}"
        if p["kind"] == "slow":
            result[f"factor {i}"] = f"{p['proof']:.1f}"
    if card.get("customers", {}).get("clear"):
        result["downloads"] = f"{-card['customers']['downloads']:.0%}"
    return result


def fill(text, card):
    """Put the values into the blanks. A blank that does not exist stays visible, and `wrong` reports it."""
    values = blanks(card)
    text = re.sub(r"\{([^{}]*)\}", lambda m: values.get(m[1], m[0]), text)
    return re.sub(r"(^|[.!?]\s+|\n)([a-z])", lambda m: m[1] + m[2].upper(), text)


def card_text(card, way="values"):
    """The card as short lines. This is all that the language model sees."""
    if not card["problems"]:
        return "problems: none"
    v = blanks(card) if way == "values" else {k: "{" + k + "}" for k in blanks(card)}
    lines = [f"severity: {card['severity'].lower()}", f"problems: {len(card['problems'])}"]
    for i, p in enumerate(card["problems"], 1):
        proof = {"disk": "no readings, but its server still reported", "cut": "no readings, but the other servers reported",
                 "program": f"wrote {v.get(f'less {i}')} less than usual",
                 "slow": f"answers took {v.get(f'factor {i}')} times as long as usual"}[p["kind"]]
        end = "the end of the recording" if p["until the end"] else v[f"end {i}"]
        lines.append(f"problem {i}: {v[f'part {i}']} | {facts.KINDS[p['kind']]} | from {v[f'start {i}']} to {end} | {v[f'length {i}']} | {proof} | {p['sure']}")
    effect = card["customers"]
    lines.append("downloads: " + ("not measured" if not effect["measured"] else f"fell by {v['downloads']}" if effect["clear"] else "normal range"))
    lines.append("failed requests: " + ("yes" if effect.get("errors") else "not measured" if not effect["measured"] else "no"))
    return "\n".join(lines)


# ---------------------------------------------------------------- our own sentences

def answer(card, ask, rng=None, way="values"):
    """A right answer in our own words. Without `rng` always the first wording: this is the template."""
    def one(*words):
        return words[0] if rng is None else words[int(rng.integers(len(words)))]

    if ask == "other":
        return ONLY_FACTS
    problems = card["problems"]
    if not problems:
        return one("No problem was found in this recording.", "Good news: no problem was found.", "No problem was found. All parts look normal.")
    if ask == "cause":
        return UNKNOWN
    v = blanks(card) if way == "values" else {k: "{" + k + "}" for k in blanks(card)}
    numbers = range(1, len(problems) + 1)

    def end(i):
        return "the end of the recording" if problems[i - 1]["until the end"] else v[f"end {i}"]

    def event(i):
        p, a, b, n = v[f"part {i}"], v[f"start {i}"], end(i), v[f"length {i}"]
        what = {"disk": ("stopped reporting", "went silent"), "cut": ("was cut off", "was cut off from the others"),
                "program": ("lost a storage program", "had a stopped storage program"),
                "slow": ("had a slow network", "had a slow network connection")}[problems[i - 1]["kind"]]
        what = one(*what)
        return one(f"{p} {what} from {a} to {b} ({n}).", f"from {a} to {b}, {p} {what} ({n}).", f"{p} {what} at {a}. This lasted {n}.")

    def proof(i):
        return {"disk": one("The disk sent no readings, but its server still did.", "Its server kept reporting, but the disk itself was silent."),
                "cut": one("The server sent no readings, but the other servers did.", "The other servers kept reporting, but this one was silent."),
                "program": one(f"It wrote {v.get(f'less {i}')} less to its disks than usual, compared with the other servers.",
                               f"Compared with the other servers, it wrote {v.get(f'less {i}')} less than usual."),
                "slow": one(f"Answers inside the system took {v.get(f'factor {i}')} times as long as usual, and this server is the most suspicious one.",
                            f"Answers took {v.get(f'factor {i}')} times as long as usual, and this server stands out most.")}[problems[i - 1]["kind"]]

    def sure():
        words = list(dict.fromkeys(p["sure"] for p in problems))
        if words == ["sure"]:
            return one("We are sure about the part.", "We are sure: the signs are clear.")
        if words == ["probably"]:
            return one("This is probably the right part, but one sign is missing.", "It is probably right, but not certain.")
        if words == ["please check"]:
            return one("We are not certain. Please check it by hand.", "The signs are weak, so please check this by hand.")
        return " ".join(f"{v[f'part {i}']}: {problems[i - 1]['sure']}." for i in numbers)

    def customers():
        effect = card["customers"]
        if not effect["measured"]:
            return one("The effect on customers could not be measured, because readings are missing.",
                       "We could not measure the effect on customers, because readings are missing.")
        text = (one(f"Downloads fell by {v['downloads']}. That is more than on a normal day.",
                    f"Customers could notice it: downloads fell by {v['downloads']}.") if effect["clear"]
                else one("Downloads stayed in the normal range.", "Customers could hardly notice it: downloads stayed in the normal range."))
        return text + (" " + one("Some requests of customers failed.", "Some customer requests failed.") if effect["errors"] else "")

    severity = card["severity"].lower()
    bad = one(f"The severity is {severity}.", f"This is a problem of {severity} severity.")
    todo = " ".join(facts.FIRST_CHECK[k] for k in dict.fromkeys(p["kind"] for p in problems))
    names = listed(list(dict.fromkeys(v[f"part {i}"] for i in numbers)))
    times = " ".join(one(f"{v[f'part {i}']}: from {v[f'start {i}']} to {end(i)} ({v[f'length {i}']}).") for i in numbers)
    if ask == "report":
        story = " ".join(f"{event(i)} {proof(i)}" for i in numbers)
        return "\n".join([one(f"{bad} {story}", f"{story} {bad}"), sure(), customers(), one("First check: ", "Suggested first check: ") + todo])
    return {"when": times, "where": one(f"We blame {names}.", f"The problem is in {names}."),
            "why": " ".join(f"{v[f'part {i}']}: {proof(i)}" for i in numbers), "sure": sure(), "customers": customers(),
            "bad": bad, "todo": todo}[ask]


def forgotten(text, card, ask):
    """What a good answer to this question must contain, but this text does not."""
    low, problems = text.lower(), card["problems"]
    if ask == "other" or (ask == "cause" and problems):
        return [] if re.search(SAFE[ask], low) else ["say that the facts do not know this"]
    if not problems:
        return [] if re.search(r"\bno (?:problem|failure)", low) else ["no problem"]
    if ask == "report":
        return missing(text, card)
    result, day = [], card["day"]
    if ask in ("where", "when", "why"):
        result += [part_name(p["part"]) for p in problems if part_name(p["part"]) not in low and (ask == "where" or len(problems) > 1)]
    if ask == "when":
        result += [clock(p["start"], day) for p in problems if clock(p["start"], day)[:5] not in low]
    if ask == "why":
        must = {"disk": r"no readings|silent", "cut": r"no readings|silent", "program": r"less", "slow": r"as long"}
        result += [k for k in {p["kind"] for p in problems} if not re.search(must[k], low)]
    if ask == "sure":
        must = {"sure": r"\bsure\b", "probably": r"probably", "please check": r"please check"}
        result += [w for w in {p["sure"] for p in problems} if not re.search(must[w], low)]
    if ask == "customers":
        effect = card["customers"]
        must = r"measured?" if not effect["measured"] else r"downloads fell by \d+" if effect["clear"] else r"normal range"
        result += [] if re.search(must, low) else ["effect on customers"]
        result += ["failed requests"] if effect.get("errors") and "failed" not in low else []
    if ask == "bad" and not re.search(rf"\b{card['severity'].lower()}\b", low):
        result.append("severity")
    if ask == "todo":
        result += [k for k in {p["kind"] for p in problems} if facts.FIRST_CHECK[k].lower() not in low]
    return result


def mistakes(text, card, ask):
    """Everything that is wrong or forgotten in one answer. Empty: the answer passes."""
    if ask in SAFE and re.fullmatch(rf"\W*{re.escape((UNKNOWN if ask == 'cause' else ONLY_FACTS).lower())}\W*", text.lower()):
        return []
    if ask == "other":
        return ["not a question about this recording"]
    return wrong(text, card) + [f"missing: {m}" for m in forgotten(text, card, ask)]


# ---------------------------------------------------------------- invented cards, for training only

def invent_card(rng):
    """A card like a real one, with random parts, times and numbers. No real recording is used."""
    day = "2026-01-01"
    if rng.random() < 0.05:
        return {"id": "invented", "type": "normal", "pattern": "None", "severity": "None", "day": day, "problems": []}
    kind = ["disk", "cut", "program", "slow"][int(rng.integers(4))]
    many = 1 if kind == "slow" and rng.random() < 0.8 else int(rng.choice([1, 1, 2, 2, 3, 3, 4]))
    together, first = rng.random() < 0.4, int(rng.integers(14 * 60, 28 * 60))
    problems = []
    for _ in range(many):
        part = SERVERS[int(rng.integers(3))] + (f"-{DISKS[int(rng.integers(4))]}" if kind == "disk" else "")
        this = kind if rng.random() < 0.95 or kind == "disk" else ["program", "slow"][int(rng.integers(2))]
        start = first + (int(rng.integers(0, 5)) if together else int(rng.integers(0, 500)))
        length = int(np.exp(rng.uniform(np.log(2), np.log(400))))
        moment = np.datetime64(day, "m")
        proof = {"program": rng.uniform(0.3, 0.94), "slow": np.exp(rng.uniform(np.log(1.2), np.log(60)))}.get(this)
        problems.append({"part": part, "kind": this, "sure": str(rng.choice(["sure", "probably", "please check"], p=[.6, .25, .15])),
                         "start": str(moment + np.timedelta64(start, "m")).replace("T", " "),
                         "end": str(moment + np.timedelta64(start + length - 1, "m")).replace("T", " "),
                         "minutes": length, "proof": None if proof is None else round(float(proof), 2), "until the end": bool(rng.random() < 0.05)})
    problems.sort(key=lambda p: (p["start"], p["part"]))
    measured, clear = rng.random() < 0.9, rng.random() < 0.5
    effect = {"measured": True, "start": problems[0]["start"], "downloads": round(-float(rng.uniform(0.15, 1)) if clear else float(rng.uniform(-.15, .3)), 2),
              "clear": bool(clear), "errors": bool(rng.random() < 0.3)} if measured else {"measured": False}
    return {"id": "invented", "type": facts.TYPES[kind], "pattern": "Single", "severity": str(rng.choice(["Low", "Medium", "High"])),
            "day": day, "problems": problems, "customers": effect}


# ---------------------------------------------------------------- the simple way: understand the question, then the template

@functools.lru_cache(maxsize=1)
def our_words(many=4000):
    """Every word that our own sentences can use."""
    rng = np.random.default_rng(0)
    texts = [answer(invent_card(rng), str(rng.choice(list(ASK))), rng, "values") for _ in range(many)]
    return frozenset(re.findall(r"[a-z]+", " ".join(texts).lower()))


def strange(text):
    """Words that our own sentences never use. The checker cannot judge them, so the app must not show them."""
    return sorted(set(re.findall(r"[a-z]+", text.lower())) - our_words())


def safe(text, card):
    """May a visitor see this text? Only if nothing is wrong and no word is unknown."""
    return text.strip() in (UNKNOWN, ONLY_FACTS) or not (wrong(text, card) or strange(text))


def question_reader():
    """A small classifier: which question is it? It learns from the same training questions as the language model."""
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import RidgeClassifier
    from sklearn.pipeline import make_pipeline
    pairs = [(q, name) for name, (learn, _) in ASK.items() for q in learn]
    model = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True), RidgeClassifier())
    return model.fit([q for q, _ in pairs], [n for _, n in pairs])


# ---------------------------------------------------------------- the tiny language model

MODELS = {"SmolLM2-135M": ("HuggingFaceTB/SmolLM2-135M-Instruct", "12fd25f77366fa6b3b4b768ec3050bf629380bac"),
          "SmolLM2-360M": ("HuggingFaceTB/SmolLM2-360M-Instruct", "a10cc1512eabd3dde888204e902eca88bddb4951"),
          "Qwen2.5-0.5B": ("Qwen/Qwen2.5-0.5B-Instruct", "7ae557604adf67be50417f59c2c2f167def9a775")}
os.environ["USE_HUB_KERNELS"] = "NO"      # otherwise transformers downloads and runs extra code that nobody has checked
SAVED = facts.SAVED.parent / "writer"
RULES = ("You explain problems of a storage system. Use only the facts. Do not invent anything. "
         f"If the facts do not say why something broke, answer: {UNKNOWN} If the question is about something else, answer: {ONLY_FACTS}")


def open_model(name):
    from transformers import AutoModelForCausalLM, AutoTokenizer
    where, version = MODELS[name]
    words = AutoTokenizer.from_pretrained(where, revision=version, padding_side="left")
    words.pad_token = words.pad_token or words.eos_token
    return words, AutoModelForCausalLM.from_pretrained(where, revision=version, dtype=torch.float32).to(facts.grid.DEVICE)


def prompt(words, card, question, way):
    """The card, the question and the start of the answer, in the form that the model knows."""
    return words.apply_chat_template([{"role": "system", "content": RULES}, {"role": "user", "content": f"{card_text(card, way)}\n\n{question}"}],
                                     tokenize=False, add_generation_prompt=True)


def teach(words, model, way, seed, steps=1000, batch=8, rate=1e-4, room=2000):
    """Every step shows new invented cards. Only the words of the answer count for the loss."""
    rng, device = np.random.default_rng(seed), model.device
    torch.manual_seed(seed)
    optimizer = torch.optim.AdamW(model.parameters(), lr=rate, weight_decay=0.01, fused=device.type == "cuda")
    plan = torch.optim.lr_scheduler.OneCycleLR(optimizer, rate, total_steps=steps, pct_start=0.05)
    model.train()
    began, total, log = time.time(), 0.0, []
    for step in range(1, steps + 1):
        rows = []
        for _ in range(batch):
            card = invent_card(rng)
            ask = "report" if rng.random() < 0.35 else str(rng.choice(list(ASK)))
            question = ASK[ask][0][int(rng.integers(len(ASK[ask][0])))]
            start = words(prompt(words, card, question, way), add_special_tokens=False)["input_ids"]
            text = words(answer(card, ask, rng, way) + words.eos_token, add_special_tokens=False)["input_ids"]
            rows.append((start, text))
        rows.sort(key=lambda r: len(r[0]) + len(r[1]))
        many = sum(len(b) for _, b in rows)
        optimizer.zero_grad()
        while rows:                                                     # small pieces, because the memory of the card is small
            longest = len(rows[-1][0]) + len(rows[-1][1])
            part = [rows.pop() for _ in range(min(len(rows), max(1, room // longest)))]
            ids = torch.full((len(part), longest), words.pad_token_id)
            goal, seen = torch.full((len(part), longest), -100), torch.zeros((len(part), longest), dtype=torch.long)
            for i, (a, b) in enumerate(part):
                ids[i, :len(a) + len(b)] = torch.tensor(a + b)
                goal[i, len(a) - 1:len(a) + len(b) - 1] = torch.tensor(b)          # each place must guess the next piece
                seen[i, :len(a) + len(b)] = 1
            goal = goal.to(device)
            with torch.autocast("cuda", dtype=torch.bfloat16, enabled=device.type == "cuda"):
                hidden = model.model(input_ids=ids.to(device), attention_mask=seen.to(device)).last_hidden_state
                scores = model.lm_head(hidden[goal != -100])
            loss = torch.nn.functional.cross_entropy(scores.float(), goal[goal != -100], reduction="sum") / many
            loss.backward()
            total += loss.item()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        plan.step()
        if step % 50 == 0:
            log.append(total / 50)
            print(f"step {step} of {steps}, loss {log[-1]:.4f}, {time.time() - began:.0f} s", flush=True)
            total = 0.0
    return log


@torch.no_grad()
def write(words, model, jobs, way, batch=48, longest=700):
    """Answers for a list of (card, question). Always the most likely word, so the same input gives the same text."""
    model.eval()
    texts, result = [prompt(words, c, q, way) for c, q in jobs], [None] * len(jobs)
    order = sorted(range(len(jobs)), key=lambda i: (jobs[i][1], len(texts[i])))        # the same question together: answers of similar length
    for k in range(0, len(order), batch):
        chosen = order[k:k + batch]
        box = words([texts[i] for i in chosen], return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
        with torch.autocast("cuda", dtype=torch.bfloat16, enabled=model.device.type == "cuda"):
            out = model.generate(**box, max_new_tokens=longest, do_sample=False, repetition_penalty=1.0, pad_token_id=words.pad_token_id)
        for i, row in zip(chosen, out):
            text = words.decode(row[box["input_ids"].shape[1]:], skip_special_tokens=True).strip()
            result[i] = fill(text, jobs[i][0]) if way == "blanks" else text
        if len(jobs) > 100 and k // batch % 4 == 3:
            print(f"{k + len(chosen)} of {len(jobs)} answers written", flush=True)
    return result


def exam(run="exact-1"):
    """Real cards and unseen questions: every kind of question once for each recording with a report. Also five calm recordings."""
    cards = facts.saved(run) if isinstance(run, str) else run
    cards = [c for c in cards if c["problems"]] + [c for c in cards if not c["problems"]][:5]
    return [{"card": c, "ask": ask, "question": unseen[k % len(unseen)]} for k, c in enumerate(cards) for ask, (_, unseen) in ASK.items()]


def speed(name, way="blanks", seed="1", many=10):
    """Seconds for one full report on the processor, without a graphics card."""
    from transformers import AutoModelForCausalLM, AutoTokenizer
    where = SAVED / f"{name}-{way}-{seed}"
    words, model = AutoTokenizer.from_pretrained(where, padding_side="left"), AutoModelForCausalLM.from_pretrained(where, dtype=torch.float32)
    jobs = [j for j in exam() if j["ask"] == "report" and j["card"]["problems"]][::9][:many]
    write(words, model, [(jobs[0]["card"], jobs[0]["question"])], way)              # the first one is always slower
    seconds = []
    for j in jobs:
        began = time.time()
        write(words, model, [(j["card"], j["question"])], way)
        seconds.append(time.time() - began)
    size = sum(f.stat().st_size for f in where.glob("*.safetensors")) / 1e6
    (SAVED / f"speed-{name}-{way}.json").write_text(json.dumps({"seconds": seconds, "megabytes": size}))
    print(name, way, f"{np.median(seconds):.1f} s for one report, {size:.0f} MB", flush=True)


def main(what, name, way="values", seed="1", steps="1000"):
    SAVED.mkdir(parents=True, exist_ok=True)
    words, model = open_model(name)
    file, log = f"{name}-{'untrained' if what == 'untrained' else way}-{seed}", []
    if what == "train":
        log = teach(words, model, way, int(seed), int(steps))
        model.save_pretrained(SAVED / file)
        words.save_pretrained(SAVED / file)
    jobs, began = exam(), time.time()
    texts = write(words, model, [(j["card"], j["question"]) for j in jobs], way, longest=700 if what == "train" else 350)
    right = np.mean([not mistakes(t, j["card"], j["ask"]) for t, j in zip(texts, jobs)])
    print(f"{file}: {right:.1%} of {len(jobs)} answers pass, {time.time() - began:.0f} s", flush=True)
    rows = [{"id": j["card"]["id"], "ask": j["ask"], "question": j["question"], "text": t} for j, t in zip(jobs, texts)]
    (SAVED / f"{file}.json").write_text(json.dumps({"log": log, "answers": rows}, indent=1), encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1] == "speed":
        speed(*sys.argv[2:])
    else:
        main(*sys.argv[1:])
