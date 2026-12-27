/** The guide: everything is blurred except one place, and an arrow from the card points at it.
 *  The light, the card and the arrow are moved in every frame, so they stay right when the page changes. */
import { useEffect, useRef, useState } from "react";
import { Icon } from "../../ui/Icons";
import { gapFor, hole, spotFor, type Box } from "./place";
import type { Stop } from "./stops";

const BAR = 78, /** ms without the place before we help or say so */ PATIENCE = 350;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The first visible part. */
const find = (what: string) => [...document.querySelectorAll<HTMLElement>(`#root ${what}`)].find((e) => e.getClientRects().length) ?? null;

/** Puts the place where the card fits beside it. */
function show(place: HTMLElement, h: number) {
  if (place.closest(".bar-top")) return scrollTo(0, 0);
  place.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
  const box = place.getBoundingClientRect(), beside = Math.max(box.left, innerWidth - box.right) > 460;
  const free = innerHeight - box.height - (beside ? 0 : h + gapFor(innerWidth));
  scrollBy({ top: box.top - Math.max(BAR, free / 2), behavior: "instant" });
}

export function Tour({ stops, last, onEnd }: { stops: Stop[]; /** the word on the last button */ last: string; onEnd: (finished: boolean) => void }) {
  const [at, setAt] = useState(0), [lost, setLost] = useState(false), stop = stops[at];
  const veil = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), arrow = useRef<SVGSVGElement>(null), next = useRef<HTMLButtonElement>(null);
  /** The light keeps its place between two stops, so it can fly. */
  const light = useRef<Box | null>(null), pressing = useRef(false);
  const go = (to: number) => { if (to >= stops.length) onEnd(true); else if (to >= 0) setAt(to); };
  const forward = () => {
    const button = stop.press ? find(stop.press) : null;
    if (button) { pressing.current = true; button.click(); pressing.current = false; }
    go(at + 1);
  };

  useEffect(() => {
    // A chosen stretch is part of the address and must stay.
    if (stop.link && !location.hash.startsWith(stop.link)) location.hash = stop.link;
    if (stop.shut) find(stop.shut)?.click();
    let place: HTMLElement | null = null, frame = 0, before = performance.now(), missing = 0, helped = false, there = false, seen = 0, top = 0, height = 0, held = true, told = false;
    setLost(false);
    const tell = (now: boolean) => { if (now !== told) { told = now; setLost(now); } };
    const hold = (found: HTMLElement, h: number) => { show(found, h); height = found.offsetHeight; top = found.getBoundingClientRect().top; };
    const free = () => { held = false; };
    addEventListener("wheel", free, { passive: true }); addEventListener("touchmove", free, { passive: true });
    const draw = (time: number) => {
      const step = Math.max(0, Math.min(60, time - before)), W = document.documentElement.clientWidth, H = innerHeight, size = { w: card.current!.offsetWidth, h: card.current!.offsetHeight };
      before = time; frame = requestAnimationFrame(draw);
      const found = find(stop.at);
      if (found !== place) { place = found; seen = 0; there = false; if (found) hold(found, size.h); }
      if (found) {
        missing = 0; seen += step;
        // Data may still come in, or the page scrolls by itself. The guide holds its place until the visitor scrolls.
        if (held && seen < 3000 && (Math.abs(found.offsetHeight - height) > 40 || Math.abs(found.getBoundingClientRect().top - top) > 12)) hold(found, size.h);
      } else {
        missing += step;
        if (missing > PATIENCE && !helped && stop.before) { helped = true; find(stop.before)?.click(); }
      }
      const spot = found && spotFor(found.getBoundingClientRect(), size, W, H);
      tell(!spot && missing > PATIENCE);
      const c = card.current!.style;
      if (!spot) {
        if (found || missing > PATIENCE) {
          light.current = null;
          veil.current!.style.clipPath = "none"; ring.current!.style.opacity = "0"; arrow.current!.classList.remove("there");
          c.left = `${(W - size.w) / 2}px`; c.top = `${(H - size.h) / 2}px`; c.opacity = "1";
        }
        return;
      }
      // At the first stop the light closes in from the whole screen.
      const goal = spot.light, now = light.current ??= { left: 0, top: 0, right: W, bottom: H }, part = there || calm() ? 1 : 1 - Math.exp(-step / 95);
      let far = 0;
      for (const k of ["left", "top", "right", "bottom"] as const) { now[k] += (goal[k] - now[k]) * part; far = Math.max(far, Math.abs(goal[k] - now[k])); }
      if (far < 1.5) there = true;
      veil.current!.style.clipPath = `path(evenodd, "${hole(now, innerWidth, H)}")`;
      Object.assign(ring.current!.style, { opacity: "1", left: `${now.left}px`, top: `${now.top}px`, width: `${now.right - now.left}px`, height: `${now.bottom - now.top}px` });
      Object.assign(c, { left: `${spot.card.left}px`, top: `${spot.card.top}px`, opacity: "1" });
      arrow.current!.setAttribute("class", `tour-arrow ${spot.side}${there ? " there" : ""}`);
      arrow.current!.querySelectorAll("path[data-way]").forEach((p) => p.setAttribute("d", spot.arrow));
    };
    draw(before);
    const focus = setTimeout(() => next.current?.focus({ preventScroll: true }), 80);
    return () => { cancelAnimationFrame(frame); clearTimeout(focus); removeEventListener("wheel", free); removeEventListener("touchmove", free); };
  }, [stop]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!["Escape", "ArrowRight", "ArrowLeft", "Tab"].includes(e.key) || (e.key.startsWith("Arrow") && (e.target as HTMLElement).matches?.("input, select, textarea")) || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") onEnd(false);
      else if (e.key === "ArrowRight") forward();
      else if (e.key === "ArrowLeft") go(at - 1);
      else { // the keyboard stays inside the card
        const all = [...card.current!.querySelectorAll("button")].filter((b) => !b.disabled), i = all.indexOf(document.activeElement as HTMLButtonElement);
        all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
      }
    };
    const click = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!stop.open || pressing.current || !find(stop.at)?.contains(target)) return;
      // First the page does its work, then the guide goes on.
      if (stop.open === "go") { if (target.closest("a, button")) setTimeout(() => go(at + 1)); }
      // A link would leave the place that the guide shows.
      else if (target.closest("a")) { e.preventDefault(); e.stopPropagation(); }
    };
    addEventListener("keydown", key, true); document.addEventListener("click", click, true);
    return () => { removeEventListener("keydown", key, true); document.removeEventListener("click", click, true); };
  });

  const chapters = [...new Set(stops.map((s) => s.chapter))], here = chapters.indexOf(stop.chapter);
  return (
    <div className="tour">
      {!stop.open && <div className="tour-shield" />}
      <div ref={veil} className="tour-veil" />
      <div ref={ring} className={`tour-ring${stop.open === "go" ? " open" : ""}`} />
      <svg ref={arrow} className="tour-arrow" aria-hidden="true">
        <defs><marker id="tour-head" viewBox="0 0 12 12" refX="8" refY="6" markerWidth="24" markerHeight="24" markerUnits="userSpaceOnUse" orient="auto"><path d="M2 1.500L10 6L2 10.500" /></marker></defs>
        <g><path data-way className="tour-edge" pathLength="1" /><path data-way pathLength="1" /><path data-way className="tour-tip" markerEnd="url(#tour-head)" /></g>
      </svg>
      <div ref={card} className="tour-card" role="dialog" aria-modal="true" aria-label="Guide">
        <ol className="tour-way">{chapters.map((c, i) => <li key={c}><button type="button" className={i < here ? "done" : undefined} aria-current={i === here ? "step" : undefined} onClick={() => go(stops.findIndex((s) => s.chapter === c))}>{c}</button></li>)}</ol>
        <div key={at} className="tour-say" aria-live="polite"><h2>{stop.title}</h2><p>{stop.text}</p>{lost && <p className="tour-wait">Waiting for this part of the page…</p>}</div>
        <div className="tour-keys">
          <button type="button" className="tour-round" aria-label="Back" disabled={!at} onClick={() => go(at - 1)}><Icon name="left" /></button>
          <button ref={next} type="button" className="tour-next" onClick={forward}>{at === stops.length - 1 ? last : "Next"}</button>
          <span>{at + 1} of {stops.length}</span>
          {at < stops.length - 1 && <button type="button" className="tour-skip" onClick={() => onEnd(false)}>Skip</button>}
        </div>
      </div>
    </div>
  );
}
