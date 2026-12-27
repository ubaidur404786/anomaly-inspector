/** The problem popup: choose the field, then the problem inside it. A new visitor is then asked if a guide would help. */
import { useEffect, useRef, useState } from "react";
import { DOMAINS, findCase } from "../lib/domains";
import { Icon, Picture } from "./Icons";

export function Welcome({ greet, onPick, onTour, onClose }: { /** false: only change the problem */ greet: boolean; onPick: (id: string) => void; onTour: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), title = useRef<HTMLHeadingElement>(null);
  const [field, setField] = useState<string | null>(null), [picked, setPicked] = useState<string | null>(null), ready = findCase(picked ?? undefined);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // The button that was pressed is gone, so the keyboard needs a new place.
  useEffect(() => { title.current?.focus(); }, [field, picked]);
  const domain = DOMAINS.find((d) => d.id === field);
  return (
    <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="welcome-in">
        <button type="button" className="round close" onClick={onClose} aria-label="Close"><Icon name="cross" /></button>
        {ready ? <div className="ask">
          <span className="float"><Picture id={ready.domain.id} /></span>
          <h1 id="welcome-title" ref={title} tabIndex={-1}>Do you want a quick guide?</h1>
          <p><strong>{ready.one.short}</strong> is ready. A few short stops show what each part does.</p>
          <p className="row"><button type="button" className="button go" onClick={onTour}>Show me around</button><button type="button" className="button plain" onClick={onClose}>I will look by myself</button></p>
          <p className="hint">You can start it later with the Guide button at the top.</p>
        </div> : !domain ? <>
          <h1 id="welcome-title" ref={title} tabIndex={-1}>{greet ? "Hi Inspector. What do you want to check today?" : "Choose another problem"}</h1>
          <p>Start with the field that is closest to your work. Every problem uses real data.</p>
          <p className="row"><a className="button plain" href="#/own" onClick={onClose}>Use my own data</a></p>
          <ul>{DOMAINS.map((d, i) => (
            <li key={d.id}><button type="button" onClick={() => setField(d.id)}>
              <span className="float" style={{ animationDelay: `${i * -0.9}s` }}><Picture id={d.id} /></span>
              <strong>{d.name}</strong><span>{d.question}</span><em className={d.cases[0].weak ? "type" : "type point"}>{d.cases[0].weak ? "Not ready yet" : `${d.cases.length} problem${d.cases.length === 1 ? "" : "s"}`}</em></button></li>))}</ul>
        </> : <>
          <button type="button" className="back" onClick={() => setField(null)}><Icon name="left" />All fields</button>
          <h1 id="welcome-title" ref={title} tabIndex={-1}>{domain.name}</h1>
          <p>Similar problems: {domain.also.toLowerCase()}.</p>
          <ul>{domain.cases.map((c) => (
            <li key={c.id}><button type="button" onClick={() => { onPick(c.id); if (greet) setPicked(c.id); else onClose(); }}>
              <span className="float"><Picture id={domain.id} /></span><strong>{c.short}</strong><span>{c.question}</span><em className={c.weak ? "type" : "type point"}>{c.weak ? "Not ready yet" : "Recorded data"}</em></button></li>))}</ul>
        </>}
      </div>
    </dialog>
  );
}
