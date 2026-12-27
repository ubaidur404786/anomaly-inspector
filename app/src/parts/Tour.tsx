/** The guide: a light on one part of the page, a hand that shows where to click, and a few words. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CaseWords } from "../lib/words";
import { Hand } from "./Icons";

interface Stop { /** the part that gets the light */ at: string; /** where the hand points */ click: string; title: string; text: string }
const ALL: Stop[] = [
  { at: "case", click: "case", title: "Change the problem", text: "Click here to switch between taxis, machines, servers and heartbeats." },
  { at: "numbers", click: "numbers", title: "The answer in four numbers", text: "How much was checked, how many alerts you got, how many real problems were caught, and how many alerts were wrong." },
  { at: "nets", click: "nets-toggle", title: "Watch how a problem is caught", text: "Data falls like rain. Red balls are real problems. Click a box to take a net away and see what falls through. The cloud tells you what each ball is." },
  { at: "votes", click: "votes", title: "Make it strict or sensitive", text: "Click a number to choose how many checks must agree. A low number finds more, but also gives more false alarms." },
  { at: "chart", click: "chart", title: "See where it happened", text: "Yellow marks are alerts. Click one to open it. Drag the small chart below to travel through time." },
  { at: "alerts", click: "alerts-row", title: "Go through the alerts", text: "Click a row to open that alert. The list also shows false alarms and the problems that were missed." },
  { at: "why", click: "why", title: "Read the reason", text: "Every alert is explained in plain words, with a picture of what was expected. Choose another check to hear its reason." },
  { at: "business", click: "business", title: "Use it for your own work", text: "Click here to check your own file, find a problem like yours, and estimate what it is worth." },
];
const STORAGE: Stop[] = [
  ALL[0],
  { at: "samples", click: "samples", title: "Choose a recording", text: "Each one is about 18 hours from a real storage system. Most of them hide a failure, but not all. Pick any of them." },
  { at: "readings", click: "signals", title: "Look at the real readings", text: "One row for each server. The three servers do the same work, so their lines should look alike. Switch the signal and look for a row that is different." },
  { at: "check", click: "check", title: "Let the inspector check", text: "The yellow button “Check for anomalies” starts it. A trained network reads all 171 sensors in your browser. This takes a few seconds." },
  { at: "answer", click: "answer", title: "Read the answer", text: "It always comes in the same order: when it happened, which part broke, and what it means. At the end you see the real answer, also when the inspector was wrong." },
];
/** The first visible part with this name. */
const find = (name: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour~="${name}"]`)].find((e) => e.getClientRects().length);

export function Tour({ kind, onEnd }: { kind: CaseWords["kind"]; onEnd: () => void }) {
  const [STOPS] = useState(() => kind === "storage" ? STORAGE : ALL.filter((s) => kind !== "patient" || s.at !== "votes"));
  const [step, setStep] = useState(0);
  const [place, setPlace] = useState<{ box: DOMRect; hand: DOMRect } | null>(null);
  const card = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState({ w: 340, h: 230 });
  const stop = STOPS[step];
  useEffect(() => {
    let frame = 0, old = "";
    let moved = false; // the data may still be loading
    const measure = () => {
      const a = find(stop.at), b = find(stop.click) ?? a;
      if (a && !moved) { moved = true; a.scrollIntoView({ block: innerWidth < 700 || a.offsetHeight > innerHeight * 0.6 ? "start" : "center", inline: "center" }); }
      if (a && b) {
        const box = a.getBoundingClientRect(), hand = b.getBoundingClientRect(), key = [box.x, box.y, box.width, box.height, hand.x, hand.y].map(Math.round).join();
        if (key !== old) { old = key; setPlace({ box, hand }); }
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    next.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame);
  }, [stop]);
  useLayoutEffect(() => { if (card.current) setSize({ w: card.current.offsetWidth, h: card.current.offsetHeight }); }, [step, place]);
  const move = (by: number) => { const to = step + by; if (to >= STOPS.length) onEnd(); else if (to >= 0) setStep(to); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onEnd();
    if (e.key === "ArrowRight") move(1);
    if (e.key === "ArrowLeft") move(-1);
    if (e.key === "Tab") { // the keyboard stays inside the card
      const all = [...card.current!.querySelectorAll("button")].filter((b) => !b.disabled), i = all.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    }
  };
  if (!place) return null;
  const { box, hand } = place, W = innerWidth, H = innerHeight, gap = 18;
  const light = { left: Math.max(4, box.left - 6), top: Math.max(4, box.top - 6), right: Math.min(W - 4, box.right + 6), bottom: Math.min(H - 4, box.bottom + 6) };
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  // Below, above, right, left, or in the lower corner, wherever the card has room.
  const x = clamp(box.left, 12, W - size.w - 12), y = clamp(box.top, 12, H - size.h - 12);
  const spot = W < 700 ? (light.top > H / 2 ? { left: 12, top: 12 } : { left: 12, bottom: 12 })
    : light.bottom + gap + size.h < H ? { left: x, top: light.bottom + gap } : light.top - gap - size.h > 0 ? { left: x, top: light.top - gap - size.h }
    : light.right + gap + size.w < W ? { left: light.right + gap, top: y } : light.left - gap - size.w > 0 ? { left: light.left - gap - size.w, top: y } : { left: W - size.w - 24, top: H - size.h - 24 };
  const tip = { left: clamp(hand.left + Math.min(hand.width * 0.5, 160), 20, W - 40), top: clamp(hand.top + Math.min(hand.height * 0.55, 150), 20, H - 50) };
  return (
    <div className="tour" onKeyDown={key}>
      <div className="light" style={{ left: light.left, top: light.top, width: light.right - light.left, height: Math.max(0, light.bottom - light.top) }} />
      <div className="tour-hand" style={tip}><i /><Hand /></div>
      <div ref={card} className="tour-card" role="dialog" aria-modal="true" aria-label="Guide" style={spot}>
        <p className="hint">Stop {step + 1} of {STOPS.length}</p>
        <div aria-live="polite"><h2>{stop.title}</h2><p>{stop.text}</p></div>
        <div className="row"><button ref={next} type="button" className="button" onClick={() => move(1)}>{step === STOPS.length - 1 ? "Start inspecting" : "Next"}</button>
          <button type="button" className="button plain" disabled={!step} onClick={() => move(-1)}>Back</button>
          {step < STOPS.length - 1 && <button type="button" className="link" onClick={onEnd}>End guide</button>}</div>
      </div>
    </div>
  );
}
