/** The reason for one alert, in words, in a picture and in maths. */
import { useEffect, useState } from "react";
import type { Alert } from "../../engine/alerts";
import type { Check, HeartInfo, Pack, PatientInfo, PointInfo } from "../../data/packs";
import { signalLine } from "../../engine/lines";
import { heartReason, patientReason, pointReason } from "../../engine/reasons";
import { CHECK_WORDS, type CaseWords } from "../../catalog/checks";
import { Choice, Maths } from "../../ui/Bits";
import { HeartEvidence, PointEvidence } from "./Evidence";
import { Strip } from "../../ui/Strip";

const DAY = 86400000;

export function Explanation({ words, pack, alert, when }: { words: CaseWords; pack: Pack<any>; alert: Alert; when: (t: number) => string }) {
  const early = alert.what === "Came too early";
  const order: Check[] = alert.checks.length ? (words.kind === "point" ? ["L2", "L5", "L4", "L1", "L3"] : early ? ["L1", "L5", "L4", "L2", "L3"] : ["L5", "L4", "L2", "L1", "L3"]) : [];
  const [check, setCheck] = useState<Check>(order.find((c) => alert.checks.includes(c)) ?? "L1");
  useEffect(() => { if (alert.checks.length && !alert.checks.includes(check)) setCheck(order.find((c) => alert.checks.includes(c))!); }, [alert.checks.join()]);
  const patient = words.kind === "patient";
  const now = patient || alert.checks.includes(check) ? check : alert.checks[0];
  const { why, how } = patient ? patientReason(pack as Pack<PatientInfo>, alert) : words.kind === "point" ? pointReason(pack as Pack<PointInfo>, alert, now) : heartReason(pack as Pack<HeartInfo>, alert, now);
  const title = alert.what;
  return (
    <>
      <h2>{title}</h2>
      <p className="when">{when(alert.start)}{alert.end - alert.start > (words.kind === "point" ? DAY / 12 : 100) ? ` to ${when(alert.end)}` : ""}
        <span className={alert.right ? "stamp good" : "stamp false"}>{alert.right ? "Real problem" : "False alarm"}</span></p>
      {!patient && <>
        <p className="agree">{alert.checks.length} of 5 checks raised this alert. Choose one to see its reason.</p>
        <Choice label="Reasons" options={alert.checks.map((c) => ({ value: c, text: CHECK_WORDS[c].name }))} value={now} onChange={setCheck} />
      </>}
      <h3>Why</h3>
      <p>{why}</p>
      {patient ? <Attention pack={pack as Pack<PatientInfo>} alert={alert} /> : words.kind === "point" ? <PointEvidence pack={pack as Pack<PointInfo>} alert={alert} check={now} /> : <HeartEvidence pack={pack as Pack<HeartInfo>} alert={alert} check={now} />}
      <h3>How unusual</h3>
      <p>{how}</p>
      <Formula kind={words.kind} check={now} pack={pack} alert={alert} />
      <p className="hint">The reason explains why the check raised an alarm. It does not prove the cause in the real world. <a href="#/trust">See how we tested the reasons</a></p>
    </>
  );
}

function Attention({ pack, alert }: { pack: Pack<PatientInfo>; alert: Alert }) {
  const slot = pack.get<Int32Array>("slot")[alert.row], chosen = pack.get<Uint8Array>("chosen").subarray(slot * 300, (slot + 1) * 300);
  const bands: { start: number; end: number }[] = [];
  chosen.forEach((c, i) => {
    if (!c) return;
    const at = alert.start + (i / 300) * 5, last = bands.at(-1);
    if (last && at - last.end < 0.06) last.end = at + 1 / 60; else bands.push({ start: at, end: at + 1 / 60 });
  });
  return <figure className="evidence"><Strip line={signalLine(pack, alert.start, alert.end)} from={alert.start} to={alert.end} kind="second" height={200} bands={bands} label="The five seconds, with the moments that decided marked" />
    <figcaption><span className="key marker-key" />The moments that decided</figcaption></figure>;
}

const FORMULA: Record<"point" | "heart", Record<Check, string>> = {
  point: {
    L1: "score = | value − usual middle | ÷ usual spread", L2: "score = | value − median of this time on the last 7 days | ÷ usual spread",
    L3: "score = 2 ^ ( − average number of questions ÷ expected number )", L4: "score = | value − predicted value | ÷ usual prediction error", L5: "score = | value − predicted value | ÷ usual prediction error",
  },
  heart: {
    L1: "score = the largest of three distances: height, spread, and how much too early", L2: "score = distance to the closest normal beat, after both are brought to the same size",
    L3: "score = 2 ^ ( − average number of questions ÷ expected number )", L4: "score = average of ( beat − redrawn beat )²", L5: "score = average of ( beat − redrawn beat )²",
  },
};

function Formula({ kind, check, pack, alert }: { kind: CaseWords["kind"]; check: Check; pack: Pack<any>; alert: Alert }) {
  if (kind === "patient") return <Maths><p className="formula">window score = average of the highest 10% of the 900 moment scores</p><p>Here: {pack.get("windowScore")[alert.row].toFixed(2)}. The alarm limit is {pack.info.limit.toFixed(2)}. It was set on 6 other people.</p></Maths>;
  if (kind === "storage") return null; // has its own page
  const score = pack.get(`score_${check}`), info = pack.info as PointInfo;
  let top = score[alert.row];
  if (kind === "point") for (let i = Math.round((alert.start - info.start) / 60000 / info.minutes); i <= (alert.end - info.start) / 60000 / info.minutes; i++) if (score[i] > top || Number.isNaN(top)) top = score[i];
  return (
    <Maths>
      <p>{CHECK_WORDS[check][kind]}</p>
      <p className="formula">{FORMULA[kind][check]}</p>
      <p>Highest score here: {top.toFixed(3)}. Alarm limit: {info.limits[check].toFixed(3)}. {kind === "point" ? "The limit is the highest score in a calm period before the test. No known problem was used to set it." : "The limit was set on an earlier part of the same person's record."}</p>
    </Maths>
  );
}
