/** The live part of "How it works": a switch between learning and use, and a note about the data. Each model has its own folder. */
import { useState, type ReactNode } from "react";
import { useLoad } from "../../../data";
import type { Architecture } from "../../../data/source";
import { fill } from "../../../catalog/architecture";
import { findCase } from "../../../catalog/domains";
import { EXPERIMENTS } from "../../../catalog/datasets";
import { InUse as CheckUse, type Choice } from "./checks/InUse";
import { Learning as CheckLearning } from "./checks/Learning";
import { meet } from "./checks/think";
import { InUse as RuleUse } from "./rule/InUse";
import { Learning as RuleLearning } from "./rule/Learning";
import { loadRule } from "./rule/think";
import { InUse as SeaUse } from "./seanet/InUse";
import { Learning as SeaLearning } from "./seanet/Learning";
import { loadFlow as loadSea } from "./seanet/think";
import { InUse as ShadUse } from "./shad/InUse";
import { Learning as ShadLearning } from "./shad/Learning";
import { loadFlow as loadShad } from "./shad/think";
import { InUse as TreeUse } from "./trees/InUse";
import { Learning as TreeLearning } from "./trees/Learning";
import { loadTrees } from "./trees/think";

/** `one`: the problem that the visitor picked. It is shown first when it belongs to the field. */
interface Asked { found: Architecture; one?: string }
const packOf = (one?: string) => findCase(one)?.one.checks?.pack;
/** The fields with a live picture. */
export const LIVE: Record<string, (p: Asked) => ReactNode> = {
  storage: Shad, heart: Heart, machine: Factory, more: General,
  server: ({ found }) => <Checks found={found} choices={[{ id: "server", text: "Cloud server" }]} />, taxi: ({ found }) => <Checks found={found} choices={[{ id: "taxi", text: "New York taxis" }]} />,
};

function Scenes({ goal, how = "How it got its weights", note, use, learn }: { goal: string; how?: string; note: ReactNode; use: ReactNode; learn: ReactNode }) {
  const [scene, setScene] = useState<"use" | "learn">("use");
  return (
    <section className="machine" aria-label="The network at work">
      <div className="machine-head">
        <div className="scenes" role="group" aria-label="What to watch"><button type="button" aria-pressed={scene === "learn"} onClick={() => setScene("learn")}><strong>Learning</strong><span>{how}</span></button><button type="button" aria-pressed={scene === "use"} onClick={() => setScene("use")}><strong>In use</strong><span>{goal}</span></button></div>
        {note}
      </div>
      {scene === "use" ? use : learn}
    </section>
  );
}
function Wait<T>({ load, children }: { load: () => Promise<T>; children: (value: T) => ReactNode }) {
  const { value, error } = useLoad(load, []);
  return value ? children(value) : <p className={error ? "warn" : "scene-wait"}>{error ?? "Loading the training…"}</p>;
}

function Shad({ found, one }: Asked) {
  const say = (t: string) => fill(t, found.numbers);
  return <Scenes goal="How it finds a failure" use={<ShadUse first={packOf(one)} />} learn={<Wait load={loadShad}>{(f) => <ShadLearning training={f.training} numbers={found.numbers} />}</Wait>} note={
    <details className="bench-note"><summary>SHAD is a benchmark. We use its recordings as our dataset.</summary>
      <div><p>A dataset is only recordings. A benchmark adds true answers and fixed rules for the score, so that methods can be compared.</p>
        <dl><div><dt>From SHAD</dt><dd>{say("the recordings of {storage_sensors} sensors, the failures caused on purpose, and the scores for “when” and “where”")}</dd></div><div><dt>From us</dt><dd>{say("the network, the choice of {storage_learned} recordings to learn from and {storage_locked} locked ones, and the correction of labels that came some minutes too late")}</dd></div></dl>
        <p>So our scores are not an official place in its ranking. <a href="https://arxiv.org/abs/2610.01168">Paper by Inria and Scality</a>, <a href="https://github.com/scality/shad">recordings (AGPL-3.0)</a>.</p></div></details>} />;
}

function Sea({ found, one }: Asked) {
  const say = (t: string) => fill(t, found.numbers);
  return <Scenes goal="How it finds a strange beat" use={<SeaUse people={found.tables.people} first={packOf(one)} />} learn={<Wait load={loadSea}>{(f) => <SeaLearning training={f.training} />}</Wait>} note={
    <details className="bench-note"><summary>This is SEA-Net, for a person it has never seen.</summary>
      <div><dl><div><dt>New person</dt><dd>SEA-Net learned from other people. It is shown here.</dd></div><div><dt>Known person</dt><dd>Five checks learned this person’s normal beats. They are explained further down.</dd></div></dl>
        <p>{say("For new persons, three trainings gave F1 scores from {seanet_low} to {seanet_high}. 1 is perfect. For some persons it fails. It is no medical tool.")}</p></div></details>} />;
}

/** Some fields have two problems, and each one has its own method. */
function Which({ label, options, first = 0 }: { label: string; first?: number; options: { name: string; show: () => ReactNode }[] }) {
  const [at, setAt] = useState(first);
  return <div className="machine"><div className="which" role="group" aria-label={label}><strong>{label}</strong>{options.map((o, i) => <button key={o.name} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{o.name}</button>)}</div>{options[at].show()}</div>;
}
function Heart({ found, one }: Asked) {
  return <Which label="Do we know this person?" first={one && EXPERIMENTS.includes(one) ? 1 : 0} options={[
  { name: "Yes: five checks", show: () => <Checks found={found} first={packOf(one)} choices={[{ id: "heart_easy", text: "Person 1: easy" }, { id: "heart_medium", text: "Person 2: medium" }, { id: "heart_hard", text: "Person 3: hard" }]} /> },
  { name: "No, a new person: SEA-Net", show: () => <Sea found={found} one={one} /> }]} />;
}
function Factory({ found, one }: Asked) {
  return <Which label="Which machine?" first={one === "machine temperature" ? 1 : 0} options={[
  { name: "Train compressor: one rule", show: () => <Rule found={found} /> }, { name: "Machine temperature: five checks", show: () => <Checks found={found} choices={[{ id: "machine", text: "Machine temperature" }]} /> }]} />;
}

function Checks({ found, choices, first }: { found: Architecture; choices: Choice[]; first?: string }) {
  const heart = choices.length > 1, start = (choices.find((c) => c.id === first) ?? choices[Math.min(1, choices.length - 1)]).id, [id, setId] = useState(start);
  return <Scenes goal={heart ? "How they find a strange beat" : "How they find a problem"} how="How they learn what is normal" use={<CheckUse choices={choices} first={start} />}
    learn={<div className="machine">{heart && <div className="which" role="group" aria-label="Person">{choices.map((c) => <button key={c.id} type="button" aria-pressed={c.id === id} onClick={() => setId(c.id)}>{c.text}</button>)}</div>}<Wait key={id} load={() => meet(id)}>{(s) => <CheckLearning s={s} numbers={found.numbers} />}</Wait></div>} note={
    <details className="bench-note"><summary>{heart ? "They learned this person’s own normal beats." : "Five simple questions instead of one big model."}</summary>
      <div><p>{heart ? "So they work only for a person with an earlier recording. For somebody new there is SEA-Net. This is no medical tool." : "No check was best everywhere. So five different ones look, and two must agree."}</p></div></details>} />;
}
function Rule({ found }: { found: Architecture }) {
  const say = (t: string) => fill(t, found.numbers);
  return <Scenes goal="How it notices a leak" how="How the limit was found" use={<Wait load={loadRule}>{(r) => <RuleUse r={r} />}</Wait>} learn={<Wait load={loadRule}>{(r) => <RuleLearning r={r} />}</Wait>} note={
    <details className="bench-note"><summary>No network here. One rule and one limit are enough.</summary>
      <div><p>{say("In the final test with later months it noticed {final_seen} of {final_leaks} leaks, but only {final_before} before its reported start. It gave {final_false} false alarms in {final_days} days.")}</p></div></details>} />;
}
function General({ found, one }: Asked) {
  const say = (t: string) => fill(t, found.numbers);
  return <Scenes goal="How the trees judge a signal" how="How the trees were made" use={<Wait load={loadTrees}>{(t) => <TreeUse t={t} first={one?.replace("example ", "")} />}</Wait>} learn={<Wait load={loadTrees}>{(t) => <TreeLearning t={t} />}</Wait>} note={
    <details className="bench-note"><summary>This model is not ready for these fields.</summary>
      <div><p>{say("It learned from servers and machines. Outside of them its balanced accuracy is only {fields_low} to {fields_high}, and guessing gives 0.50. It missed all five examples below.")}</p></div></details>} />;
}
