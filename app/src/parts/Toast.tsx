/** One short message at the bottom, for example why something grey cannot be used here. */
import { useEffect, useState } from "react";

const EVENT = "toast";
export const toast = (text: string) => { dispatchEvent(new CustomEvent(EVENT, { detail: text })); };

export function Toast() {
  const [told, setTold] = useState<{ text: string; at: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    const show = (e: Event) => {
      setTold({ text: (e as CustomEvent<string>).detail, at: Date.now() });
      clearTimeout(timer);
      timer = window.setTimeout(() => setTold(null), 7000);
    };
    addEventListener(EVENT, show);
    return () => { removeEventListener(EVENT, show); clearTimeout(timer); };
  }, []);
  return <div className="toast-place" role="status">{told && <p key={told.at} className="toast"><span>{told.text}</span><button type="button" onClick={() => setTold(null)}>Close</button></p>}</div>;
}
