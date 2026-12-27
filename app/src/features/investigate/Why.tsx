/** The "why" text. The fixed text is always there. Where the AI wrote a text that passed the check, it can be shown too. */
import { useState } from "react";
import type { Question } from "../../data/source";
import { source, useLoad } from "../../data";

export function Why({ text, question, paper }: { text: string; question: Question; paper?: boolean }) {
  const { value: written } = useLoad(() => source.write(question), [JSON.stringify(question)]), [ai, setAi] = useState(false);
  return (
    <div className="why" aria-live="polite">
      <p>{ai ? written : text}</p>
      {ai && <small>Written by AI and saved. Every number was compared with the facts.</small>}
      {written && !paper && <button type="button" className="link" onClick={() => setAi(!ai)}>{ai ? "Show the fixed text" : "Show the text of the AI"}</button>}
    </div>
  );
}
