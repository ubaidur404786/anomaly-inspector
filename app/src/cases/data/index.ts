/** The one place that chooses the source. The website has no server, so it uses the saved files. */
import { useEffect, useState } from "react";
import { saved } from "./saved";
import type { Architecture } from "./source";

export const source = saved;

let numbers: Promise<Architecture["numbers"]> | null = null;
/** The measured numbers, asked once. After an error the next page asks again. */
export const useNumbers = () => useLoad(() => (numbers ??= source.architecture().then((found) => found.numbers, (e) => { numbers = null; throw e; })), []);

/** Load something and keep the last good value while a new one is on its way. */
export function useLoad<T>(load: () => Promise<T>, needs: unknown[]) {
  const [state, setState] = useState<{ value?: T; error?: string; busy: boolean }>({ busy: true });
  useEffect(() => {
    let current = true;
    setState((old) => ({ ...old, busy: true }));
    load().then((value) => current && setState({ value, busy: false }), (e: Error) => current && setState({ error: e.message, busy: false }));
    return () => { current = false; };
  }, needs);
  return state;
}
