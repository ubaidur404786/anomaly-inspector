/** The clock of a scene: it goes through `end` phases, then to the next item. It rests while nobody can see it. */
import { useEffect, useRef, useState } from "react";
import { still } from "./Stage";

export function useRun({ count, first, end, speeds, waiting = false }: { count: number; first: number; /** length of one item */ end: number; /** steps in a second */ speeds: readonly number[]; waiting?: boolean }) {
  const last = end - 0.01, now = useRef(still() ? last : 0), [k, setK] = useState(first), [phase, setPhase] = useState(Math.floor(now.current));
  const [playing, setPlaying] = useState(() => !still()), [speed, setSpeed] = useState(1), [open, setOpen] = useState<string | null>(null), [seen, setSeen] = useState(true), place = useRef<HTMLDivElement>(null), frame = useRef(0), [turn, setTurn] = useState(0);
  useEffect(() => { const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); watch.observe(place.current!); return () => watch.disconnect(); }, []);
  // a frame that is already ordered would move the new moment on, so it is cancelled first
  const at = (to: number) => { cancelAnimationFrame(frame.current); setTurn((t) => t + 1); now.current = Math.max(0, Math.min(last, to)); setPhase(Math.floor(now.current)); };
  /** To another item: from its start while playing, else to its finished picture. */
  const go = (to: number, step = playing ? 0 : last) => { setK(Math.max(0, Math.min(count - 1, to))); at(step); };
  const running = playing && seen && !waiting && !open;
  useEffect(() => {
    if (!running) return;
    let before = performance.now(); frame.current = requestAnimationFrame(function next(time) {
      now.current += (Math.max(0, Math.min(100, time - before)) / 1000) * speeds[speed]; before = time;
      if (now.current >= end) { if (k >= count - 1) { at(last); setPlaying(false); } else { setK(k + 1); at(0); } return; }
      setPhase(Math.floor(now.current)); frame.current = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame.current);
  }, [running, speed, k, turn]);
  return { k, now, phase, playing, speed, open, place, running, setPlaying, setSpeed, setOpen, go, last,
    /** Stop, and show this moment of the item. */ stop: (to: number) => { setPlaying(false); at(to); },
    toggle: () => { if (!playing && now.current >= last - 0.01) { setK(k < count - 1 ? k + 1 : first); at(0); } setPlaying(!playing); } };
}
export const SPEED_NAMES = ["Slow", "Normal", "Fast"];
/** How far a part of the picture is, from 0 to 1. */
export const part = (now: number, from: number, length = 1) => Math.max(0, Math.min(1, (now - from) / length));
