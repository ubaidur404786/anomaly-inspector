/** The guide tour. It moves through the real pages and marks one place on each. The page stays usable. */
import { useEffect, useRef, useState } from "react";
import type { Stop } from "../lib/tour";

export function Tour({ stops, onClose }: { stops: Stop[]; onClose: () => void }) {
  const [at, setAt] = useState(0), title = useRef<HTMLHeadingElement>(null), stop = stops[at];
  useEffect(() => {
    if (location.hash !== stop.link) location.hash = stop.link;
    let place: Element | null = null, tries = 0;
    // The page may still be loading its data, and it may draw the place again.
    const look = () => {
      const found = document.querySelector(`#root ${stop.at}`);
      if (found !== place) {
        place?.classList.remove("toured");
        place = found;
        place?.scrollIntoView({ block: found && (found as HTMLElement).offsetHeight > innerHeight * 0.6 ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      place?.classList.add("toured");
      if (++tries > 60) clearInterval(timer);
    };
    const timer = setInterval(look, 200), focus = setTimeout(() => title.current?.focus({ preventScroll: true }), 60);
    return () => { clearInterval(timer); clearTimeout(focus); place?.classList.remove("toured"); };
  }, [stop]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <section className="tour" aria-label="Guide tour">
      <small>Step {at + 1} of {stops.length}</small>
      <h2 ref={title} tabIndex={-1}>{stop.title}</h2>
      <p>{stop.text}</p>
      <div className="row">
        {at > 0 && <button type="button" className="button plain" onClick={() => setAt(at - 1)}>Back</button>}
        {at < stops.length - 1 ? <><button type="button" className="button go" onClick={() => setAt(at + 1)}>Next</button><button type="button" className="link" onClick={onClose}>End the tour</button></>
          : <button type="button" className="button go" onClick={onClose}>Finish</button>}
      </div>
    </section>
  );
}
