/** The fields of work and the real problems inside them. Every text for choosing a problem is here. */
export interface Case { id: string; short: string; question: string; /** the same data on the older, more detailed page */ checks: { id: string; pack?: string } | null; /** the method does not work for it yet */ weak?: boolean }
export interface Domain { id: string; name: string; question: string; also: string; cases: Case[]; /** why there is no forecast */ noFuture?: string }

/** `id` of a case is the name of its recording. */
export const DOMAINS: Domain[] = [
  { id: "machine", name: "Factory machines", question: "Is this machine about to break?", also: "Pumps, lifts, wind turbines, cooling rooms",
    cases: [{ id: "compressor 1", checks: null, short: "Train compressor", question: "Is air leaking somewhere?" }, { id: "machine temperature", checks: { id: "machine" }, short: "Machine temperature", question: "Is this machine about to break?" }] },
  { id: "server", name: "Servers and cloud", question: "When did the server start to fail?", also: "Payment systems, apps, networks, call centres",
    cases: [{ id: "cloud server", checks: { id: "server" }, short: "Cloud server", question: "When did the server start to fail?" }] },
  { id: "storage", name: "Storage systems", question: "Which part of the system broke?", also: "Production lines, wind farms, groups of equal machines", cases: [
    { id: "storage disk", checks: { id: "storage", pack: "1773767785" }, short: "Disks go silent", question: "Which of twelve disks stopped?" }, { id: "storage cut", checks: { id: "storage", pack: "1774026232" }, short: "A server disappears", question: "Which server was cut off?" },
    { id: "storage slow", checks: { id: "storage", pack: "1774292005" }, short: "Everything is slow", question: "Which server slows the others down?" }, { id: "storage program", checks: { id: "storage", pack: "1774844998" }, short: "A program stops", question: "Which server writes too little?" },
    { id: "storage missed", checks: { id: "storage", pack: "1775270764" }, short: "A failure we missed", question: "What does our method not see?" }] },
  { id: "heart", name: "Heartbeats", question: "Which heartbeats are different?", also: "Engine cycles, repeated production steps", noFuture: "The next heartbeat cannot be planned like a repair, and a forecast here could look like medical advice. So we make none.", cases: [
    { id: "heart easy", checks: { id: "heart", pack: "heart_easy" }, short: "Person 1: easy", question: "Which beats have a strange shape?" }, { id: "heart medium", checks: { id: "heart", pack: "heart_medium" }, short: "Person 2: medium", question: "Which beats come too early?" },
    { id: "heart hard", checks: { id: "heart", pack: "heart_hard" }, short: "Person 3: hard", question: "Which beats differ only a little?" }, { id: "new patient", checks: { id: "new-patient", pack: "patient_good" }, short: "A new person", question: "Something is wrong, but where?" },
    { id: "new patient failed", checks: { id: "new-patient", pack: "patient_bad" }, short: "A person it fails on", question: "When should you not trust it?" }] },
  { id: "taxi", name: "City and demand", question: "Which days were not normal days?", also: "Shop sales, website visits, electricity use, bookings", cases: [{ id: "city taxis", checks: { id: "taxi" }, short: "New York taxis", question: "Which days were not normal days?" }] },
  { id: "more", name: "More fields", question: "Weather sensors, traffic, finance and others", also: "Short examples only, our method is not ready for them", noFuture: "These examples have at most 128 readings and no dates. That is too short to test a forecast.", cases: [
    { id: "example weather", checks: null, short: "Weather sensor", question: "Is this reading possible?", weak: true }, { id: "example traffic", checks: null, short: "Road traffic", question: "Is this a normal hour?", weak: true },
    { id: "example finance", checks: null, short: "Exchange rate", question: "Is this jump unusual?", weak: true }, { id: "example iot", checks: null, short: "Connected device", question: "Is this device used normally?", weak: true },
    { id: "example social", checks: null, short: "Social media", question: "Is this attention normal?", weak: true }] },
];
/** Opened when nobody chose yet: all five checks, and every known problem is caught. */
export const FIRST = "cloud server";

const OLD: Record<string, string> = { taxi: "city taxis", machine: "machine temperature", server: "cloud server", heart: "heart medium", "new-patient": "new patient", storage: "storage disk" };

/** The three views of every problem, each with one short line. */
export const PHASES = [{ id: "history", name: "History", line: "Check saved data" }, { id: "live", name: "Live", line: "Watch data arrive" }, { id: "future", name: "Future", line: "See what may come" }] as const;
/** "checks" is the page that calculates in the browser. Only some recordings have it, so it is a link beside the views. */
export type Phase = (typeof PHASES)[number]["id"] | "checks";
/** Names of the views in older addresses. */
const BEFORE: Record<string, Phase> = { past: "history", current: "live" };

/** Why a view does not fit this problem. null: it does. */
export function closed(domain: Domain, one: Case, phase: Phase): string | null {
  if (phase === "future" && domain.noFuture) return one.weak ? "Too few readings" : "Not for heartbeats";
  return null;
}

/** Why there is no forecast, in full. */
export const reasonOf = (domain: Domain) => domain.noFuture ?? "It is not tested yet: too little is recorded. Until then we show nothing instead of a guess.";

export function findCase(id: string | undefined) {
  for (const domain of DOMAINS) for (const one of domain.cases) if (one.id === id) return { domain, one };
  return null;
}
const phaseOf = (text = ""): Phase => (text === "checks" ? text : PHASES.find((p) => p.id === text)?.id ?? (Object.hasOwn(BEFORE, text) ? BEFORE[text] : "history"));
/** What the address asks for: #/inspect/<case>/<phase>/<view>. Anything unknown becomes the first case and its history. */
export function readPlace(route: string[]) {
  let name = "";
  try { name = decodeURIComponent(route[1] ?? ""); } catch { /* a broken address */ }
  // Addresses from before the three phases, such as #/inspect/taxi, still work.
  const old = OLD[name];
  if (old) return { ...findCase(old)!, phase: "checks" as Phase };
  return { ...(findCase(name) ?? findCase(FIRST)!), phase: phaseOf(route[2]) };
}
export const architectureLink = (field = "") => `#/architecture${field && `/${field}`}`;
export const caseLink = (id: string, phase: Phase = "history") => `#/inspect/${encodeURIComponent(id)}/${phase}`;
