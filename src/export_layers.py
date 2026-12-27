"""Run our trained networks once on a real recording and keep what every layer answered.

The drawings on the page "How it works" show these numbers. Nothing is learned here.
Run from the project folder:  python -m src.export_layers
"""
import base64
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import pandas as pd

from senior import grid
from src import patients as P

DATA = Path("app/public/data")
OUT = DATA / "cases/layers.json"
PAST, BEAT = 127, 288
STRANGE_RECORD, STRANGE_KIND = "100", "V"           # the calm heart of the page "Try it", and its one strange beat
SERVER = "1774292005"                               # a server with a slow network, shown in the app


def picture(values, columns=None):
    """A table of numbers as a small grey picture: 0 is the lowest number, 255 the highest."""
    x = np.atleast_2d(np.asarray(values, "float64"))
    real = list(x.shape)
    if columns and x.shape[1] > columns:
        x = np.stack([part.mean(1) for part in np.array_split(x, columns, axis=1)], 1)
    low, high = float(x.min()), float(x.max())
    small = np.round((x - low) / ((high - low) or 1) * 255).astype("uint8")
    return {"rows": x.shape[0], "columns": x.shape[1], "real": real, "low": round(low, 3), "high": round(high, 3),
            "data": base64.b64encode(small.tobytes()).decode()}


def line(values, digits=3):
    return [round(float(v), digits) for v in np.asarray(values).ravel()]


def look_inside(name, x, wanted):
    """Every wanted step of a saved network, for the input x."""
    model = onnx.load(DATA / f"models/{name}.onnx")
    known = {o.name for o in model.graph.output}
    model.graph.output.extend(onnx.ValueInfoProto(name=w) for w in wanted if w not in known)
    session = onnxruntime.InferenceSession(model.SerializeToString(), providers=["CPUExecutionProvider"])
    return dict(zip(wanted, session.run(wanted, {"x": np.asarray(x, "float32")})))


class Saved:
    """One .json and .bin pair of the app."""

    def __init__(self, name):
        self.info = json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))
        self.raw = (DATA / f"{name}.bin").read_bytes()

    def get(self, name):
        a = self.info["arrays"][name]
        return np.frombuffer(self.raw, a["type"], a["length"], a["at"])


def forest_path(pack, row, names):
    """The questions that one tree asks about this row, and the score of all trees."""
    feature, threshold, left, right, roots = (pack.get(f"forest_{k}") for k in ("feature", "threshold", "left", "right", "roots"))
    paths = []
    for root in roots:
        node, asked = root, []
        while feature[node] >= 0:
            low = np.float32(row[feature[node]]) <= threshold[node]
            asked.append({"name": names[feature[node]], "value": round(float(row[feature[node]]), 2),
                          "limit": round(float(threshold[node]), 2), "yes": bool(low)})
            node = left[node] if low else right[node]
        paths.append((float(threshold[node]), asked))
    lengths = [p for p, _ in paths]
    score = 2 ** (-np.mean(lengths) / pack.info["forestPath"])
    return {"trees": len(roots), "lengths": line(lengths, 1), "usual": round(pack.info["forestPath"], 1), "score": round(float(score), 3),
            "asked": min((a for _, a in paths if len(a) >= 3), key=len)}


def point_example(name):
    """The most surprising value inside a marked problem of the test part."""
    pack, blocks = Saved(name), ["conv1d", "add_20", "add_37", "add_54", "add_71", "add_88", "add_105"]
    info, value = pack.info, pack.get("value")
    inside = np.zeros(len(value), bool)
    for a, b in info["windows"]:
        inside[max(a, info["testStart"]):b] = True
    ratio = np.minimum(pack.get("score_L4") / info["limits"]["L4"], pack.get("score_L5") / info["limits"]["L5"])
    at = int(np.argmax(np.where(inside, ratio, -1)))
    day = 1440 // info["minutes"]

    earlier = [np.median(value[max(0, at - k * day - 2):at - k * day + 3]) for k in range(1, 8) if at - k * day >= 0]
    now = float(value[at])
    facts = [now, now - value[at - 1], now - np.median(value[at - 10:at]), now - np.median(value[at - 60:at]), now - np.median(earlier)]
    names = ["the value", "change since the last value", "against the last 10", "against the last 60", "against the same time"]

    found = {"when": int(info["start"] + at * info["minutes"] * 60000), "minutes": info["minutes"], "past": line(value[at - PAST:at]), "came": round(now, 2)}
    result = {"forest": {**found, "facts": [[n, round(float(f), 2)] for n, f in zip(names, facts)], **forest_path(pack, facts, names),
                         "limit": round(info["limits"]["L3"], 3)}}
    for check, wanted in (("L4", ["linear", "relu", "linear_1", "relu_1", "y"]), ("L5", [*blocks, "select", "y"])):
        spread = info["spread"][check]
        past = value[at - PAST:at] / spread
        middle = np.median(past)
        x = np.clip(past - middle, -20, 20)
        out = look_inside(f"{name}_{check}", x[None], wanted)
        expected = (float(out["y"][0]) + middle) * spread
        center, usual = info["usual"][check]
        score = abs((now - expected - center) / usual)
        assert np.isclose(score, pack.get(f"score_{check}")[at], rtol=0.02), (name, check, score, pack.get(f"score_{check}")[at])
        maps = {k: picture(out[k][0] if out[k][0].ndim == 2 else out[k][0][:, None]) for k in wanted if k != "y"}
        result["dense" if check == "L4" else "tcn"] = {**found, "input": line(x), "maps": maps, "expected": round(expected, 2),
                                                       "score": round(float(score), 2), "limit": round(info["limits"][check], 2)}
    return result


def beat_example():
    """The two networks redraw a normal beat and a strange beat of the same person."""
    pack = Saved("create")
    signal, _, beats = P.load_patient(STRANGE_RECORD)
    place = int(beats["sample"][beats["type"] == STRANGE_KIND].iloc[0])
    cut = signal[place - 162:place + 126]
    strange = cut - np.median(cut)
    normal = pack.get("learned")[:BEAT]
    result = {}
    for name, check, wanted in (("beat_dense", "L4", ["linear", "relu", "linear_1", "linear_2", "relu_1", "y"]),
                                ("beat_cnn", "L5", ["relu", "relu_1", "relu_2", "linear", "view_2", "relu_4", "relu_5", "y"])):
        spread = pack.info["spread"][check]
        out = look_inside(f"create_{check}", np.stack([strange, normal]) / spread, wanted)
        drawn = out["y"] * spread
        errors = ((np.stack([strange, normal]) - drawn) ** 2).mean(1) / pack.info["scale"][check]
        maps = {k: picture(out[k][0] if out[k][0].ndim == 2 else out[k][0][:, None]) for k in wanted if k != "y"}
        result[name] = {"input": line(strange), "drawn": line(drawn[0]), "normal": line(normal), "normalDrawn": line(drawn[1]), "maps": maps,
                        "score": round(float(errors[0]), 1), "normalScore": round(float(errors[1]), 1), "limit": round(pack.info["limits"][check], 1)}
    # Check 3: what five basic shapes cannot explain
    mean, parts, variance = pack.get("pcaMean"), pack.get("pcaParts").reshape(-1, BEAT), pack.get("pcaVariance")
    amounts = parts @ (strange - mean)
    rest = strange - mean - amounts @ parts
    facts, names = [np.log((amounts ** 2 / variance).sum()), np.log((rest ** 2).mean())], ["size of the five shapes", "what they cannot explain"]
    result["beat_forest"] = {"input": line(strange), "facts": [[n, round(float(f), 2)] for n, f in zip(names, facts)],
                             **forest_path(pack, facts, names), "limit": round(pack.info["limits"]["L3"] * pack.info["scale"]["L3"], 3)}
    return result


def seanet_example():
    """The clearest five seconds of a person that the network has never seen."""
    pack = Saved("patient_good")
    score = np.where(pack.get("windowAbnormal") == 1, pack.get("windowScore"), -np.inf)
    best = int(np.argmax(score))
    start, rate = int(pack.get("windowStart")[best]), pack.info["rate"]
    window = pack.get("signal")[start * rate:(start + 5) * rate] / pack.info["gain"]
    shifted = window - np.sort(window)[(len(window) - 1) // 2]
    x = np.clip(shifted / max(1e-3, shifted.std(ddof=1)), -10, 10)
    wanted = ["conv1d", "relu_2", "relu_5", "relu_8", "relu_11", "sigmoid", "linear_2", "moments", "window"]
    out = look_inside("seanet", x[None, None], wanted)
    moments = out["moments"][0].ravel()
    seconds = pack.get("second")
    strange = [round(float(s - start), 2) for s, a in zip(seconds, pack.get("abnormal")) if a and start <= s < start + 5]
    assert abs(float(out["window"].ravel()[0]) - score[best]) < 0.3, (out["window"], score[best])
    top = np.sort(np.argsort(-moments)[:len(moments) // 10])
    return {"seanet": {"input": line(x[::2], 2), "maps": {k: picture(out[k][0], 90) for k in wanted[:5]},
                       "gate": line(out["sigmoid"].ravel()[::5]), "class": line(out["linear_2"].ravel()[::5]), "moments": line(moments[::5]),
                       "top": [int(t) for t in top], "strange": strange, "score": round(float(out["window"].ravel()[0]), 2),
                       "limit": round(pack.info["limit"], 2), "second": start}}


def storage_example():
    """Three servers side by side. The network of one of them was slow."""
    pack = Saved(f"storage/{SERVER}")
    info, minute = pack.info, pack.get("minute")
    values = pd.DataFrame(pack.get("values").reshape(len(info["sensors"]), -1).T, columns=info["sensors"],
                          index=pd.to_datetime(int(info["start"]), unit="ms") + pd.to_timedelta(minute, unit="min"))
    servers, _ = grid.describe(values)
    out = look_inside("storage-servers", servers, ["clamp", "relu", "relu_2", "relu_4", "relu_6", "sigmoid", "score"])
    score = out["score"]
    broken = int(info["truth"][0]["part"][-1]) - 1
    own, _ = grid.part_sensors(values.columns)
    highest = [round(float(np.sort(s)[-10:].mean()), 2) for s in score]
    assert int(np.argmax(highest)) == broken, highest
    truth = [round((info["truth"][0][k] - info["start"]) / 60000) for k in ("start", "end")]
    count = score.shape[1]
    top = np.sort(np.argsort(-score[broken])[:10])
    chosen = own.index("cpu_usage_ratio")
    return {"twins": {"maps": {k: picture(out[k][broken], 90) for k in ("clamp", "relu", "relu_2", "relu_4", "relu_6")},
                      "views": [line([p.mean() for p in np.array_split(out["clamp"][broken][chosen * 3 + v], 90)]) for v in range(3)],
                      "gate": line([p.mean() for p in np.array_split(out["sigmoid"][broken].ravel(), 90)]),
                      "scores": [line([p.max() for p in np.array_split(s, 90)]) for s in score], "highest": highest, "broken": broken + 1,
                      "sensors": len(own), "minutes": count, "truth": truth, "top": [int(t) for t in top]}}


def main():
    result = {name: point_example(name) for name in ("server", "machine", "taxi")}
    result |= beat_example() | seanet_example() | storage_example()
    OUT.write_text(json.dumps(result, allow_nan=False, separators=(",", ":"), default=lambda v: round(float(v), 3)), encoding="utf-8")
    for key, r in result.items():
        for part, found in (r.items() if key in ("server", "machine", "taxi") else [(key, r)]):
            print(key, part, {k: v for k, v in found.items() if k in ("score", "limit", "expected", "came", "normalScore", "highest", "broken", "strange", "truth", "minutes", "sensors")})
            if "asked" in found:
                print("   ", found["facts"], found["asked"])
            else:
                print("   ", {k: m["real"] for k, m in found["maps"].items()})
    print(f"saved {OUT}: {OUT.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
