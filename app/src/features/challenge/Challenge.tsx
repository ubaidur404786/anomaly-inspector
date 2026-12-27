import { useMemo, useState } from "react";
import { allChecks, clock, day, heartAlerts, pointAlerts, type Alert, type Truth } from "../../engine/alerts";
import { loadPack, type HeartInfo, type Pack, type PointInfo } from "../../data/packs";
import { CASES } from "../../catalog/checks";
import { useLoad, Waiting } from "../../ui/Bits";
import { Strip, type Line } from "../../ui/Strip";
import { pointLine, signalLine } from "../../engine/lines";

interface Round { pack: string; title: string; task: string; after: string; days?: number; window?: number; quiet?: boolean; shift?: number; exact?: [number, number] }
const ROUNDS: Round[] = [
  { pack: "heart_easy", title: "A heartbeat", task: "One beat in these six seconds is not normal. Click on it.", after: "This beat came early and is much larger. It is easy for a person and easy for the checks.", window: 6, shift: 0.7 },
  { pack: "taxi", title: "New York taxis", task: "Ten days of taxi rides. One day was a public holiday. Which one?", after: "It was Thanksgiving. The morning rush is missing.", window: 1, days: 10, shift: 0.15, exact: [Date.UTC(2014, 10, 27), Date.UTC(2014, 10, 28)] },
  { pack: "heart_medium", title: "Another heart", task: "Look at the rhythm. Click on the problem, or say that nothing is wrong.", after: "Every beat here is normal. Doctors and checks agree. An inspector that always finds something is not useful.", window: 6, quiet: true },
  { pack: "machine", title: "A factory machine", task: "Ten days of temperature. When did the machine break down?", after: "The temperature falls far below normal. This was the complete breakdown.", window: 3, days: 10, shift: -0.2 },
  { pack: "machine", title: "The same machine, 11 days earlier", task: "There is an early warning in these days. Can you see it?", after: "This one is hard. The people who labelled the data wrote that the early sign is subtle. Two checks together also miss it. One check alone finds it, but then you get more false alarms.", window: 2, days: 8, shift: 0.1 },
  { pack: "heart_hard", title: "A quiet mistake", task: "Every beat has a normal shape. One comes at the wrong time.", after: "This beat came too early. Its shape is normal, so only a check that measures time can see it.", window: 6, shift: -0.8 },
];

interface View { line: Line; from: number; to: number; kind: "date" | "second"; truth: Truth[]; alerts: Alert[] }

function makeView(round: Round, pack: Pack<any>): View {
  if (round.days) {
    const info = pack.info as PointInfo, words = CASES.find((c) => c.id === round.pack)!;
    const all = pointAlerts(pack, words.windows!, allChecks, 2), [a, b] = info.windows[round.window!], step = info.minutes * 60000, half = (round.days * 86400000) / 2;
    const center = info.start + ((a + b) / 2) * step + round.shift! * half, from = center - half, to = Math.min(center + half, all.to);
    const line = pointLine(pack, Math.round((from - info.start) / step), Math.round((to - info.start) / step));
    return { line, from: line.x[0], to: line.x[line.x.length - 1], kind: "date", truth: round.exact ? [{ start: round.exact[0], end: round.exact[1], name: "The holiday" }] : all.truth.filter((t) => t.start < to && t.end > from), alerts: all.alerts.filter((x) => x.start < to && x.end > from) };
  }
  const all = heartAlerts(pack as Pack<HeartInfo>, allChecks, round.pack === "heart_hard" ? 1 : 2);
  const at = (p: number) => ({ from: p - 3 + (round.shift ?? 0), to: p + 3 + (round.shift ?? 0) });
  const inside = (list: { start: number; end: number }[], v: { from: number; to: number }) => list.filter((t) => t.start < v.to + 0.3 && t.end > v.from - 0.3);
  let spot = at(20);
  if (round.quiet) for (let p = 5; p < all.to - 5; p++) { if (!inside(all.truth, at(p)).length && !inside(all.alerts, at(p)).length) { spot = at(p); break; } }
  if (!round.quiet) {
    const good = all.alerts.filter((x) => x.right && x.peak > 5 && inside(all.truth, at(x.peak)).length === 1 && inside(all.alerts, at(x.peak)).length === 1 && (round.pack !== "heart_hard" || x.what === "Came too early"));
    if (good.length) spot = at(good[Math.floor(good.length / 2)].peak);
  }
  return { line: signalLine(pack, spot.from, spot.to), ...spot, kind: "second", truth: inside(all.truth, spot) as Truth[], alerts: inside(all.alerts, spot) as Alert[] };
}

export function Challenge() {
  const [number, setNumber] = useState(0);
  const [results, setResults] = useState<{ you: boolean; tool: boolean }[]>([]);
  const done = number >= ROUNDS.length;
  const you = results.filter((r) => r.you).length, tool = results.filter((r) => r.tool).length;
  if (done) return (
    <div className="page challenge">
      <h1>{you > tool ? "You beat the inspector" : you === tool ? "A draw" : "The inspector wins this time"}</h1>
      <p className="lead">You got {you} of {ROUNDS.length} right. The inspector got {tool}.</p>
      <p className="lead">You looked at {ROUNDS.length} short pieces. The inspector looks at every heartbeat and every five minutes, day and night, and it never gets tired. That is what it is for. Judging the alert is still your job.</p>
      <p><a className="button" href="#/inspect">Look at the real cases</a> <button type="button" className="button plain" onClick={() => { setNumber(0); setResults([]); }}>Play again</button></p>
    </div>);
  return <Play key={number} round={ROUNDS[number]} number={number} you={you} tool={tool} onDone={(r) => setResults([...results, r])} onNext={() => { setNumber(number + 1); window.scrollTo(0, 0); }} />;
}

function Play({ round, number, you, tool, onDone, onNext }: { round: Round; number: number; you: number; tool: number; onDone: (r: { you: boolean; tool: boolean }) => void; onNext: () => void }) {
  const { data, error } = useLoad(() => loadPack<any>(round.pack), round.pack);
  const view = useMemo(() => data && makeView(round, data), [data]);
  const [answer, setAnswer] = useState<number | "nothing" | null>(null);
  const [cursor, setCursor] = useState(0.5); // for the keyboard
  const [verdict, setVerdict] = useState<{ you: boolean; tool: boolean } | null>(null);
  const reply = (a: number | "nothing") => {
    if (!view || answer !== null) return;
    const room = (view.to - view.from) * 0.015, on = (t: { start: number; end: number }, p: number) => p >= t.start - room && p <= t.end + room;
    const mine = a === "nothing" ? view.truth.length === 0 : view.truth.some((t) => on(t, a));
    const right = view.truth.length === 0 ? view.alerts.length === 0 : view.alerts.some((x) => view.truth.some((t) => x.start <= t.end && x.end >= t.start));
    setAnswer(a); setVerdict({ you: mine, tool: right }); onDone({ you: mine, tool: right });
  };
  const key = (e: React.KeyboardEvent) => {
    if (answer !== null) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setCursor((c) => Math.min(1, Math.max(0, c + (e.key === "ArrowLeft" ? -0.02 : 0.02)))); }
    if (e.key === "Enter" && view) reply(view.from + cursor * (view.to - view.from));
  };
  const when = (t: number) => (round.days ? day(t) : clock(t));
  const extra = view ? view.alerts.filter((x) => !view.truth.some((t) => x.start <= t.end && x.end >= t.start)).length : 0;
  return (
    <div className="page challenge">
      <p className="count">Round {number + 1} of {ROUNDS.length}. You {you}, inspector {tool}.</p>
      <h1>{round.title}</h1>
      <p className="lead">{round.task}</p>
      {!view ? <Waiting error={error} height={320} /> : (
        <div className="paper" tabIndex={answer === null ? 0 : -1} onKeyDown={key} aria-label="Click on the problem. With the keyboard: arrow keys move the line, Enter answers.">
          <Strip line={view.line} from={view.from} to={view.to} kind={view.kind} height={320} yTicks={!!round.days} cursor={answer === null ? "crosshair" : undefined} label={round.task}
            bands={answer !== null ? view.alerts.map((a) => ({ start: a.start, end: a.end, label: "Inspector" })) : []} truth={answer !== null ? view.truth.map((t) => ({ ...t, label: t.name })) : undefined} truthName={view.truth.length ? "The truth" : "The truth: nothing is wrong"}
            onPointer={(e, s, phase) => { if (answer !== null) return; if (phase === "move") setCursor(e.nativeEvent.offsetX / s.width); if (phase === "up") reply(s.back(e.nativeEvent.offsetX)); }}
            over={(s) => { const x = typeof answer === "number" ? s.x(answer) : answer === null ? cursor * s.width : null; return x === null ? null : <g className="guess"><line x1={x} x2={x} y1={6} y2={s.height + 20} />{answer !== null && <text x={Math.min(s.width - 20, Math.max(20, x))} y={s.height + 12} textAnchor="middle">You</text>}</g>; }} />
        </div>)}
      {answer === null ? <p><button type="button" className="button plain" disabled={!view} onClick={() => reply("nothing")}>Nothing is wrong here</button></p> : verdict && view && (
        <section className="reveal" aria-live="polite">
          <h2>{verdict.you ? "Right" : "Not this time"}{verdict.tool === verdict.you ? (verdict.you ? ", and the inspector agrees" : ", and the inspector was wrong too") : verdict.tool ? ". The inspector had it right" : ". The inspector was wrong"}</h2>
          <p>{round.after}{view.truth.length ? ` It was ${round.days ? "around" : "at"} ${when((view.truth[0].start + view.truth[0].end) / 2)}.` : ""}{extra > 0 ? ` The inspector also raised ${extra === 1 ? "one false alarm" : `${extra} false alarms`} here.` : ""}</p>
          <button type="button" className="button" onClick={onNext}>{number + 1 < ROUNDS.length ? "Next round" : "See the result"}</button>
        </section>)}
    </div>
  );
}
