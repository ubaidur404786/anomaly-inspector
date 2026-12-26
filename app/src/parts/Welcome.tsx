/** The greeting: first choose a problem, then choose if you want the guide. */
import { useEffect, useRef, useState } from "react";
import { CASES } from "../lib/words";
import { Icon, Picture } from "./Icons";

export const TYPE = { point: "Strange moment", heart: "Strange pattern", patient: "Place unknown", storage: "Many sensors" } as const;

export function Welcome({ greet, onPick, onGuide, onClose }: { /** false: only change the data */ greet: boolean; onPick: (id: string) => void; onGuide: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const words = CASES.find((c) => c.id === picked);
  return (
    <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="welcome-in">
        <button type="button" className="round close" onClick={onClose} aria-label="Close"><Icon name="cross" /></button>
        {!words ? <>
          <h1 id="welcome-title">{greet ? "Hi Inspector. What do you want to check today?" : "Choose another problem"}</h1>
          <p>Every choice opens real data in which something really went wrong.</p>
          <ul>{CASES.map((c, i) => (
            <li key={c.id}><button type="button" autoFocus={i === 0} onClick={() => { onPick(c.id); if (greet) setPicked(c.id); else onClose(); }}>
              <span className="float" style={{ animationDelay: `${i * -0.9}s` }}><Picture id={c.id} /></span>
              <strong>{c.short}</strong><span>{c.question}</span><em className={`type ${c.kind}`}>{TYPE[c.kind]}</em></button></li>))}</ul>
          <dl className="types"><div><dt>Strange moment</dt><dd>One value is wrong for its time.</dd></div><div><dt>Strange pattern</dt><dd>The values are fine, but the shape or the rhythm is wrong.</dd></div><div><dt>Place unknown</dt><dd>You know something went wrong, but not where.</dd></div><div><dt>Many sensors</dt><dd>One broken part changes many signals. You need the cause.</dd></div></dl>
        </> : (
          <div className="ask">
            <span className="float"><Picture id={words.id} /></span>
            <h1 id="welcome-title">Do you want a quick guide?</h1>
            <p>{words.short} is ready. A few short stops show what each part does.</p>
            <p className="row"><button type="button" className="button" autoFocus onClick={onGuide}>Show me around</button><button type="button" className="button plain" onClick={onClose}>I will look by myself</button></p>
            <p className="hint">You can start it later with the Guide button at the top.</p>
          </div>)}
      </div>
    </dialog>
  );
}
