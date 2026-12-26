import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CASES } from "./lib/words";
import { Business } from "./pages/Business";
import { Challenge } from "./pages/Challenge";
import { Dashboard } from "./pages/Dashboard";
import { How } from "./pages/How";
import { Storage } from "./pages/Storage";
import { Trust } from "./pages/Trust";
import { Icon, type IconName } from "./parts/Icons";
import { Tour } from "./parts/Tour";
import { Welcome } from "./parts/Welcome";

const Create = lazy(() => import("./pages/Create").then((m) => ({ default: m.Create })));
const PAGES: { id: string; name: string; icon: IconName }[] = [
  { id: "inspect", name: "Dashboard", icon: "board" }, { id: "business", name: "For your business", icon: "bag" }, { id: "challenge", name: "Challenge", icon: "target" },
  { id: "try", name: "Try to fool it", icon: "pencil" }, { id: "trust", name: "Can I trust it?", icon: "shield" }, { id: "how", name: "How it works", icon: "book" }];
const SOURCE = "https://github.com/ubaidur404786/anomaly-inspector";

const readRoute = () => location.hash.replace(/^#\/?/, "").split("/");
/** One greeting for each visit. The browser may refuse to remember it, then we greet again. */
const memory = { get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* not important */ } } };

export function App() {
  const [route, setRoute] = useState(readRoute);
  const [pop, setPop] = useState<"greet" | "change" | null>(() => (readRoute()[0] === "" && !memory.get("greeted") ? "greet" : null));
  const [tour, setTour] = useState(false);
  const [last, setLast] = useState(() => CASES.find((c) => c.id === readRoute()[1])?.id ?? CASES[0].id);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    let page = readRoute()[0];
    const change = () => {
      const next = readRoute();
      setRoute(next);
      if ((next[0] === "inspect" || next[0] === "") && CASES.some((c) => c.id === next[1])) setLast(next[1]);
      if (next[0] !== page) { page = next[0]; window.scrollTo(0, 0); main.current?.focus({ preventScroll: true }); }
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const page = PAGES.some((p) => p.id === route[0]) ? route[0] : "inspect";
  const title = PAGES.find((p) => p.id === page)!.name, words = CASES.find((c) => c.id === last)!;
  useEffect(() => { document.title = `${title} | Anomaly Inspector`; }, [title]);
  const close = () => { memory.set("greeted", "yes"); setPop(null); };
  const guide = () => { close(); if (page !== "inspect") location.hash = `#/inspect/${last}`; setTour(true); };
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <aside className="side">
        <a href={`#/inspect/${last}`} className="brand">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect x="13" y="1" width="9" height="30" className="marker on" /><path d="M1 19h10l3 3 4-17 4 19 2-5h7" className="pen" /></svg>
          <span>Anomaly Inspector</span>
        </a>
        <nav aria-label="Pages">{PAGES.map((p) => <a key={p.id} href={p.id === "inspect" ? `#/inspect/${last}` : `#/${p.id}`} aria-current={page === p.id ? "page" : undefined} data-tour={p.id === "business" ? "business" : undefined}><Icon name={p.icon} />{p.name}</a>)}</nav>
        <div className="side-foot"><p>Real data and trained models. Everything runs in your browser. This is a study project and not a medical tool.</p><p><a href="#/how">Data and licences</a><a href={SOURCE}>Source code</a></p></div>
      </aside>
      <div className="body">
        <header className="bar-top">
          <button type="button" className="case" data-tour="case" onClick={() => setPop("change")}><span>Checking</span><strong>{words.short}</strong><Icon name="down" /></button>
          <button type="button" className="button guide" onClick={guide}><Icon name="help" />Guide</button>
        </header>
        <main ref={main} id="main" tabIndex={-1}>
          <Suspense fallback={<p className="page">Loading the page…</p>}>
            {page === "business" ? <Business /> : page === "challenge" ? <Challenge /> : page === "try" ? <Create /> : page === "trust" ? <Trust /> : page === "how" ? <How /> : words.kind === "storage" ? <Storage words={words} /> : <Dashboard id={last} />}
          </Suspense>
        </main>
      </div>
      {pop && <Welcome greet={pop === "greet"} onPick={(id) => { location.hash = `#/inspect/${id}`; setLast(id); }} onGuide={guide} onClose={close} />}
      {tour && <Tour kind={words.kind} onEnd={() => { setTour(false); window.scrollTo(0, 0); }} />}
    </div>
  );
}
