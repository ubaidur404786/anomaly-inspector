/** The popup: choose a dataset, then a problem in it. A new visitor sees the way to the guide above it. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DATASETS, EXPERIMENTS, detailsOf, problemsOf, shortResult, type Dataset } from "../../catalog/datasets";
import { source, useLoad } from "../../data";
import type { Architecture, Machine } from "../../data/source";
import { Icon } from "../../ui/Icons";
import { BEFORE, guideOf } from "../tour/stops";
import { Drawing } from "./Drawings";
import { GuideButton } from "./GuideButton";

/** greet: somebody new. guide: the first two steps of the guide. change: another problem. */
export type Mode = "greet" | "guide" | "change";
const CLOSEST = "Each one is a real kind of system. Take the one closest to your work.";
interface Props { mode: Mode; /** the problem that is open now */ now: string; onPick: (id: string) => void; onGuide: () => void; onClose: () => void }
export function Welcome({ mode, now, onPick, onGuide, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null), guide = mode === "guide";
  const [chosen, setChosen] = useState<string | null>(null);
  const { value } = useLoad(async () => { const [found, machines] = await Promise.all([source.architecture(), source.machines()]); return { found, machines }; }, []);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // The button that was pressed is gone, so the keyboard needs a new place.
  useEffect(() => { title.current?.focus(); dialog.current?.scrollTo(0, 0); }, [chosen, mode]);
  const set = DATASETS.find((d) => d.id === chosen);
  /** "Next" takes the outlined card: the open problem, or the first one of another dataset. */
  const marked = set && (set.cases.includes(now) ? now : problemsOf(set)[0]?.id);
  const next = () => { if (!set) setChosen(DATASETS.find((d) => d.cases.includes(now))!.id); else if (marked) onPick(marked); else setChosen(null); };
  const heading = (text: string) => <h1 id="welcome-title" ref={title} tabIndex={-1}>{text}</h1>;
  return (
    <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (!guide && e.target === dialog.current) onClose(); }}>
      <div className="welcome-in">
        {!guide && <button type="button" className="round close" onClick={onClose} aria-label="Close"><Icon name="cross" /></button>}
        {mode === "greet" && <div className="welcome-top"><GuideButton onClick={onGuide} /></div>}
        {guide && <div className="welcome-guide">
          <div className="tour-card">
            <div key={chosen} className="tour-say">{heading(!set ? "Pick a dataset" : set.results ? `${set.domain}: our results` : "Pick a problem")}
              <p>{!set ? CLOSEST : set.results ? "Only results here, no recording. Next: pick another dataset." : `These problems are hidden in ${set.name}. Pick one to find it.`}</p></div>
            <div className="tour-keys">
              <button type="button" className="tour-next" onClick={next}>Next</button>
              <span>{set ? 2 : 1} of {BEFORE + guideOf(now, { warned: true }).filter((s) => !s.ask).length}</span>
              <button type="button" className="tour-skip" onClick={onClose}>Skip</button>
            </div>
          </div>
          <svg viewBox="0 0 40 46" aria-hidden="true"><path d="M20 3v36M7 27l13 13 13-13" /><path d="M20 3v36M7 27l13 13 13-13" /></svg>
        </div>}
        {!set ? <>
          {!guide && <div className="welcome-say">{heading("Pick a dataset")}<p>{CLOSEST}</p></div>}
          <ul className={guide ? "sets lit" : "sets"}>{DATASETS.map((d) => <SetCard key={d.id} set={d} found={value?.found} open={mode !== "greet" && d.cases.includes(now)} onOpen={() => setChosen(d.id)} />)}</ul>
          {!guide && <p className="row foot"><a className="button plain" href="#/own" onClick={onClose}>Use my own data</a></p>}
        </> : <>
          {!guide && <button type="button" className="back" onClick={() => setChosen(null)}><Icon name="left" />All datasets</button>}
          {!guide && heading(set.results ? `${set.domain}: our results` : `${set.domain}: pick a problem`)}
          {set.results ? <Results set={set} found={value?.found} guide={guide} onClose={onClose} />
            : <ul className={guide ? "problems lit" : "problems"}>{problemsOf(set).map((c) => <ProblemCard key={c.id} id={c.id} name={c.short} question={c.question} machine={value?.machines.find((m) => m.name === c.id)} open={mode !== "greet" && c.id === marked} onOpen={() => onPick(c.id)} />)}</ul>}
        </>}
      </div>
    </dialog>
  );
}

const Badge = ({ look, children }: { look: Dataset["look"]; children: ReactNode }) => <em className={`badge ${look}`}>{children}</em>;

function SetCard({ set, found, open, onOpen }: { set: Dataset; found?: Architecture; open: boolean; onOpen: () => void }) {
  return (
    <li className={open ? "set open" : "set"}>
      <button type="button" onClick={onOpen}>
        <span className="set-art"><span className="float"><Drawing id={set.id} /></span></span>
        <span className="set-name"><strong>{set.domain}</strong><Badge look={set.look}>{set.badge}</Badge></span>
        <span className="set-soft">Dataset: {set.name}</span>
        <span className="set-score">{set.score && <b>{found ? set.score(found) : "…"}</b>}<span>{set.meaning}</span></span>
      </button>
      <details><summary>Details</summary>
        {found && <dl>{detailsOf(set, found).map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>}
        <a href={set.source} target="_blank" rel="noreferrer">Source of {set.name}</a>
      </details>
    </li>
  );
}

function ProblemCard({ id, name, question, machine, open, onOpen }: { id: string; name: string; question: string; machine?: Machine; open: boolean; onOpen: () => void }) {
  const result = shortResult(machine);
  return (
    <li className={open ? "set open" : "set"}><button type="button" onClick={onOpen}>
      <span className="set-art"><span className="float"><Drawing id={id} /></span></span>
      <strong>{name}</strong><span className="set-soft">{question}</span>
      <span className="tags">{EXPERIMENTS.includes(id) && <Badge look="">Experiment</Badge>}{result.text && <Badge look={result.look}>{result.text}</Badge>}</span>
    </button></li>
  );
}

/** Numbers only: we may not show the data itself. */
function Results({ set, found, guide, onClose }: { set: Dataset; found?: Architecture; guide: boolean; onClose: () => void }) {
  return <>
    <ul className="problems">{found && set.results!(found).map((r) => (
      <li key={r.name} className="set still"><span className="set-art"><span className="float"><Drawing id={set.id} /></span></span><strong>{r.name}</strong><span className="set-score"><b>{r.score}</b><span>F1 score</span></span><span className="set-soft">Best: {r.check}</span></li>))}</ul>
    <p>{set.weak}</p>
    {!guide && <p className="row foot"><a className="button plain" href="#/how" onClick={onClose}>See all results</a></p>}
  </>;
}
