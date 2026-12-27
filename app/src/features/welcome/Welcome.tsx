/** The popup: choose a dataset, then a problem in it. A new visitor is then asked if a guide would help. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DATASETS, EXPERIMENTS, detailsOf, problemsOf, shortResult, type Dataset } from "../../catalog/datasets";
import { findCase } from "../../catalog/domains";
import { source, useLoad } from "../../data";
import type { Architecture, Machine } from "../../data/source";
import { Icon } from "../../ui/Icons";
import { Drawing } from "./Drawings";

interface Props { /** false: only change the problem */ greet: boolean; /** the problem that is open now */ now: string; onPick: (id: string) => void; onTour: () => void; onClose: () => void }
export function Welcome({ greet, now, onPick, onTour, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null);
  const [chosen, setChosen] = useState<string | null>(null), [picked, setPicked] = useState<string | null>(null), ready = findCase(picked ?? undefined);
  const { value } = useLoad(async () => { const [found, machines] = await Promise.all([source.architecture(), source.machines()]); return { found, machines }; }, []);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // The button that was pressed is gone, so the keyboard needs a new place.
  useEffect(() => { title.current?.focus(); dialog.current?.scrollTo(0, 0); }, [chosen, picked]);
  const set = DATASETS.find((d) => d.id === chosen);
  const heading = (text: string) => <h1 id="welcome-title" ref={title} tabIndex={-1}>{text}</h1>;
  return (
    <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="welcome-in">
        <button type="button" className="round close" onClick={onClose} aria-label="Close"><Icon name="cross" /></button>
        {ready ? <div className="ask">
          <span className="float"><Drawing id={ready.one.id} /></span>
          {heading("Do you want a quick guide?")}
          <p><strong>{ready.one.short}</strong> is ready.</p>
          <p className="row"><button type="button" className="button go" onClick={onTour}>Show me around</button><button type="button" className="button plain" onClick={onClose}>I will look by myself</button></p>
          <p className="hint">Later: the Guide button at the top.</p>
        </div> : !set ? <>
          {heading(greet ? "Hi Inspector. Pick a dataset." : "Pick a dataset")}
          <ul className="sets">{DATASETS.map((d) => <SetCard key={d.id} set={d} found={value?.found} open={!greet && d.cases.includes(now)} onOpen={() => setChosen(d.id)} />)}</ul>
          <p className="row foot"><a className="button plain" href="#/own" onClick={onClose}>Use my own data</a>{greet && <button type="button" className="button plain" onClick={onClose}>Skip</button>}</p>
        </> : <>
          <button type="button" className="back" onClick={() => setChosen(null)}><Icon name="left" />All datasets</button>
          {heading(set.results ? `${set.name}: our results` : `${set.name}: pick a problem`)}
          {set.results ? <Results set={set} found={value?.found} onClose={onClose} />
            : <ul className="problems">{problemsOf(set).map((c) => <ProblemCard key={c.id} id={c.id} name={c.short} question={c.question} machine={value?.machines.find((m) => m.name === c.id)} open={!greet && c.id === now}
              onOpen={() => { onPick(c.id); if (greet) setPicked(c.id); else onClose(); }} />)}</ul>}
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
        <span className="set-name"><strong>{set.name}</strong><Badge look={set.look}>{set.badge}</Badge></span>
        <span className="set-soft">{set.domain}</span>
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
function Results({ set, found, onClose }: { set: Dataset; found?: Architecture; onClose: () => void }) {
  return <>
    <ul className="problems">{found && set.results!(found).map((r) => (
      <li key={r.name} className="set still"><span className="set-art"><span className="float"><Drawing id={set.id} /></span></span><strong>{r.name}</strong><span className="set-score"><b>{r.score}</b><span>F1 score</span></span><span className="set-soft">Best: {r.check}</span></li>))}</ul>
    <p>{set.weak}</p>
    <p className="row foot"><a className="button plain" href="#/how" onClick={onClose}>See all results</a></p>
  </>;
}
