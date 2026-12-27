/** The frame of the website: menu, address, guide, and the page. Two groups of pages share it:
 *  "cases" shows the saved answers of the full system, "pages" calculates in the browser. */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { source, useLoad } from "../data";
import type { Verdict } from "../data/source";
import { datasetOf } from "../catalog/datasets";
import { DOMAINS, FIRST, architectureLink, caseLink, findCase, readPlace } from "../catalog/domains";
import { Architecture } from "../features/architecture/Architecture";
import { Dashboard } from "../features/dashboard/Dashboard";
import { Overview } from "../features/overview/Overview";
import { Own } from "../features/own/Own";
import { Proof } from "../features/proof/Proof";
import { Report } from "../features/report/Report";
import { Savings } from "../features/savings/Savings";
import { Start, type Known } from "../features/start/Start";
import { Phases } from "../features/dashboard/Phases";
import { Tour } from "../features/tour/Tour";
import { BEFORE, checksStops, detailsOf, guideOf } from "../features/tour/stops";
import { GuideButton } from "../features/welcome/GuideButton";
import { Welcome, type Mode } from "../features/welcome/Welcome";
import casesStyle from "../styles/cases.css?inline";
import { CASES } from "../catalog/checks";
import { Business } from "../features/business/Business";
import { Challenge } from "../features/challenge/Challenge";
import { Checks } from "../features/checks/Checks";
import { How } from "../features/architecture/How";
import { Storage } from "../features/checks/Storage";
import { Trust } from "../features/proof/Trust";
import { Icon, type IconName } from "../ui/Icons";
import { Toast } from "../ui/Toast";
import pagesStyle from "../styles/checks.css?inline";

const Create = lazy(() => import("../features/create/Create").then((m) => ({ default: m.Create })));
interface Page { id: string; name: string; icon: IconName; /** the menu entry it belongs to */ under?: string }
const GROUPS: { name: string; pages: Page[] }[] = [
  { name: "", pages: [{ id: "", name: "Start", icon: "home" }, { id: "inspect", name: "Dashboard", icon: "board" }, { id: "overview", name: "All warnings", icon: "bell" }] },
  { name: "For your work", pages: [{ id: "business", name: "For your business", icon: "bag" }, { id: "own", name: "My own data", icon: "file" }, { id: "savings", name: "Savings", icon: "clock" }] },
  { name: "Look behind it", pages: [{ id: "proof", name: "Can I trust it?", icon: "shield" }, { id: "architecture", name: "How it works", icon: "book" }] },
  { name: "Play and learn", pages: [{ id: "challenge", name: "Challenge", icon: "target" }, { id: "try", name: "Try to fool it", icon: "pencil" }] }];
/** Opened from another page, not from the menu. */
const MORE: Page[] = [{ id: "report", name: "Report", icon: "file", under: "" }, { id: "trust", name: "Tests of the reasons", icon: "shield", under: "proof" }, { id: "how", name: "The checks in detail", icon: "book", under: "architecture" }];
const PAGES = [...GROUPS.flatMap((g) => g.pages), ...MORE];
/** These pages calculate in the browser and have their own style sheet. "inspect" joins them for the view "Checks". */
const CALCULATING = ["business", "challenge", "try", "trust", "how"];
const SOURCE = "https://github.com/ubaidur404786/anomaly-inspector";

const readRoute = () => location.hash.replace(/^#\/?/, "").split("/");

const caseOfPack = (pack: string) => DOMAINS.flatMap((d) => d.cases).find((c) => c.checks?.pack === pack)!.id;

export function App() {
  const [route, setRoute] = useState(readRoute), [last, setLast] = useState(() => (readRoute()[0] === "inspect" ? readPlace(readRoute()).one.id : FIRST));
  const [pop, setPop] = useState<Mode | null>(() => (readRoute()[0] === "" ? "greet" : null));
  const [tour, setTour] = useState<"guide" | "details" | "checks" | null>(null), [picked, setPicked] = useState<string | null>(null), [changes, setChanges] = useState(0), [problem, setProblem] = useState("");
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    // Another field on the Architecture page is a new page for the reader, another day on the Dashboard is not.
    const placeOf = (r: string[]) => (r[0] === "architecture" ? r.slice(0, 2).join("/") : r[0]);
    let page = placeOf(readRoute());
    const change = () => {
      const next = readRoute();
      setRoute(next);
      if (next[0] === "inspect") setLast(readPlace(next).one.id);
      if (placeOf(next) !== page) { page = placeOf(next); window.scrollTo(0, 0); main.current?.focus({ preventScroll: true }); }
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const page = PAGES.find((p) => p.id === route[0]) ?? PAGES[0], place = readPlace(route), field = page.id === "architecture" ? DOMAINS.find((d) => d.id === route[1]) : undefined;
  // "How it works" of another field: the button at the top must not name a problem from somewhere else.
  const case_ = field && !field.cases.some((c) => c.id === last) ? { domain: field, one: field.cases[0] } : findCase(last)!;
  const checks = page.id === "inspect" && place.phase === "checks" ? place.one.checks : null, calculating = !!checks || CALCULATING.includes(page.id);
  useEffect(() => { document.title = `${page.name} | Anomaly Inspector`; }, [page]);
  // Each guide belongs to one group of pages.
  useEffect(() => { if (calculating) setTour(null); }, [calculating]);

  const close = () => setPop(null), endTour = (finished: boolean) => { setTour(null); if (!finished) return; if (!checks) location.hash = caseLink(last); window.scrollTo(0, 0); };
  /** After the guide the visitor picks a problem and goes on alone. */
  const play = () => { setTour(null); setPop("change"); };
  const choose = (id: string) => { setLast(id); setPicked(id); };
  // The guide begins with the dataset. Only the pages that calculate have their own short one.
  const openGuide = () => { if (checks) setTour("checks"); else { setTour(null); setPop("guide"); } };
  const pick = (id: string) => { choose(id); close(); if (pop === "guide") { location.hash = "#/"; setTour("guide"); } else location.hash = caseLink(id); };
  const { value, error } = useLoad(async () => {
    const [machines, warnings, reports] = await Promise.all([source.machines(), source.warnings(), source.reports()]);
    return { machines, warnings, reports };
  }, [changes]);
  const refresh = () => setChanges((n) => n + 1);
  const onMark = (id: number, verdict: Verdict) => { setProblem(""); source.mark(id, verdict).then(refresh, (e: Error) => setProblem(`The mark was not saved. ${e.message}`)); };
  const known: Known | null = value ? { ...value, onMark } : null;
  const under = page.under ?? page.id;
  return (
    <div className="shell">
      <style>{calculating ? pagesStyle : casesStyle}</style>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <aside className="side">
        <a href="#/" className="brand">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect x="13" y="1" width="9" height="30" className="marker on" /><path d="M1 19h10l3 3 4-17 4 19 2-5h7" className="pen" /></svg>
          <span>Anomaly Inspector</span>
        </a>
        <nav aria-label="Pages">{GROUPS.map((g) => [g.name && <h2 key={g.name}>{g.name}</h2>, ...g.pages.map((p) => (
          <a key={p.id} href={p.id === "inspect" ? caseLink(last) : `#/${p.id}`} aria-current={under === p.id && page.id !== "report" ? "page" : undefined} data-tour={p.id === "business" ? "business" : undefined}><Icon name={p.icon} />{p.name}</a>))])}</nav>
        <div className="side-foot"><p>Real data and trained models. A study project, not a medical tool.</p><p><a href="#/how">Data and licences</a> <a href={SOURCE}>Source code</a></p></div>
      </aside>
      <div className="body">
        <header className="bar-top">
          {page.id === "" ? <span /> : <button type="button" className="case" data-tour="case" title="Change the dataset or the problem" onClick={() => setPop("change")}><span>{datasetOf(case_.one.id).name}</span><strong>{case_.one.short}</strong><Icon name="down" /></button>}
          <GuideButton small onClick={openGuide} />
          {!calculating && <a className="button plain how" href={architectureLink(page.id === "" ? "" : case_.domain.id)}><Icon name="book" /><span>How it works</span></a>}
        </header>
        <main ref={main} id="main" tabIndex={-1}>
          {problem && <p className="warn" role="alert">{problem}</p>}
          {checks && <div className="above"><p>{place.domain.name}{checks.id !== "storage" && `: ${place.one.short}`}. The answer on this page is calculated now, in your browser.</p><Phases one={place.one} phase="checks" /></div>}
          {page.under && calculating && <div className="above"><p><a href={`#/${page.under}`}>Back to “{PAGES.find((p) => p.id === page.under)!.name}”</a></p></div>}
          <Suspense fallback={<p className="page">Loading the page…</p>}>
            {checks ? (checks.id === "storage" ? <Storage key={place.one.id} words={CASES.find((c) => c.id === "storage")!} first={checks.pack} /> : <Checks key={place.one.id} id={checks.id} pack={checks.pack} onPack={(pack) => { location.hash = caseLink(caseOfPack(pack), "checks"); }} />)
              : page.id === "business" ? <Business /> : page.id === "challenge" ? <Challenge /> : page.id === "try" ? <Create /> : page.id === "trust" ? <Trust /> : page.id === "how" ? <How />
              : error ? <div className="page"><h1>The data did not load</h1><p className="warn">{error}</p><p><button type="button" className="button" onClick={refresh}>Try again</button></p></div>
              : !known ? <p className="page">Loading…</p>
              : page.id === "overview" ? <Overview {...known} /> : page.id === "inspect" ? <Dashboard key={`${place.one.id} ${place.phase}`} {...known} route={route} />
              : page.id === "architecture" ? <Architecture key={route[1]} machines={known.machines} field={route[1]} one={last} /> : page.id === "proof" ? <Proof {...known} />
              : page.id === "own" ? <Own {...known} view={route[1]} onChange={refresh} /> : page.id === "report" ? <Report key={route.join("/")} {...known} route={route} />
              : page.id === "savings" ? <Savings machines={known.machines} /> : <Start {...known} now={picked} onChoose={() => setPop("change")} onPick={choose} />}
          </Suspense>
        </main>
      </div>
      <Toast />
      {pop && <Welcome mode={pop} now={last} onPick={pick} onGuide={openGuide} onClose={close} />}
      {tour && tour !== "checks" && !calculating && known && <Tour key={`${tour} ${last}`} stops={(tour === "guide" ? guideOf : detailsOf)(last, { warned: known.warnings.some((w) => w.machine === last), wide: innerWidth >= 760 })}
        before={tour === "guide" ? BEFORE : 0} onMore={() => setTour("details")} onPlay={play} last="Start inspecting" onEnd={endTour} />}
      {tour === "checks" && checks && <Tour stops={checksStops(CASES.find((c) => c.id === checks.id)!.kind)} last="Start inspecting" onEnd={endTour} />}
    </div>
  );
}
