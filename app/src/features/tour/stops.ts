/** What the guide shows, in the order in which somebody needs it. At most 14 words for each stop. */
import type { CaseWords } from "../../catalog/checks";
import { architectureLink, caseLink, findCase } from "../../catalog/domains";

export interface Stop {
  chapter: string; title: string; text: string;
  /** what gets the light */ at: string; /** the page it is on */ link?: string;
  /** "use": the visitor may try this place. "go": a click there also goes on */ open?: "use" | "go"; /** what "Next" presses for the visitor */ press?: string;
  /** pressed once when the place is not there yet */ before?: string; /** pressed once when it is in the way */ shut?: string;
}

/** The dashboard from top to bottom, then the model, then the tests. */
export function tourOf(id: string, { warned, wide }: { /** there is a warning to look at */ warned: boolean; wide: boolean }): Stop[] {
  const link = caseLink(id), model = architectureLink(findCase(id)?.domain.id);
  return [
    { chapter: "Choose", title: "Start here", text: "Switch the dataset or the problem with this button.", link, at: ".case" },
    { chapter: "Choose", title: "Three views", text: "History is saved data. Live replays it. Future is a forecast.", link, at: ".phases" },
    { chapter: "Find", title: "The short result", text: "What was checked, what was caught, and what was wrong.", link, at: ".numbers" },
    { chapter: "Find", title: "Pick one", text: warned ? "Every anomaly is here, also false alarms and missed ones." : "Our method missed this problem. We show that too.", link, at: ".finds", open: "go" },
    { chapter: "Find", title: "See it in the data", text: warned ? "Yellow is our warning. The dark bar is a real problem." : "The dark bar is the real problem. No yellow: no warning.", link, at: ".bench .strip" },
    { chapter: "Answer", title: "Investigate", text: "Press it to get the answer.", link, at: ".investigate", open: "go", press: ".investigate" },
    { chapter: "Answer", title: "Read the answer", text: warned ? "What it is, the possible cause, and why. Click a line for more." : "What the data says, and that our method did not see it.", link, at: ".answer > section", before: ".investigate", open: "use" },
    { chapter: "Look inside", title: "Each net is one model", text: "Red balls are real problems. A net that catches one gives a warning.", link, at: ".nets-body" },
    { chapter: "Look inside", title: "How does it work?", text: "Press it to see the model at work.", link, at: "a.how", open: "go", press: "a.how" },
    { chapter: "Look inside", title: "Two films", text: "“Learning” shows the training. “In use” shows it finding problems.", link: model, at: ".scenes", open: "use" },
    ...(wide ? ([
      { chapter: "Look inside", title: "Go deeper", text: "Every plus opens the step behind it. Press this one.", link: model, at: ".stage .plus", open: "go", press: ".stage .plus", shut: ".sheet-close" },
      { chapter: "Look inside", title: "The real numbers", text: "This is what the model calculated here, step by step.", link: model, at: ".sheet", before: ".stage .plus", open: "use" }] satisfies Stop[]) : []),
    { chapter: "Trust", title: "Can you trust it?", text: "All our test results are here, also the failures.", link: "#/proof", at: ".verdicts" },
    { chapter: "Trust", title: "Now your data", text: "Choose a CSV file. It stays in your browser.", link: "#/own", at: ".upload" },
  ];
}

const mark = (name: string) => `[data-tour~="${name}"]`;
const CHANGE: Stop = { chapter: "Choose", title: "Start here", text: "Switch the dataset or the problem with this button.", at: mark("case") };
const CHECKS: Stop[] = [CHANGE,
  { chapter: "Find", title: "The short result", text: "What was checked, what was caught, and what was wrong.", at: mark("numbers") },
  { chapter: "Find", title: "Each net is one check", text: "Untick a box and see what falls through.", at: mark("nets"), open: "use" },
  { chapter: "Find", title: "Strict or sensitive", text: "How many checks must agree? Fewer finds more, with more false alarms.", at: mark("votes"), open: "go" },
  { chapter: "Find", title: "See where it happened", text: "Yellow marks are alerts. A click opens one.", at: mark("chart"), open: "use" },
  { chapter: "Answer", title: "Pick one", text: "Every alert is here, also false alarms and missed problems.", at: mark("alerts") },
  { chapter: "Answer", title: "Read the reason", text: "What was expected, and what came instead.", at: mark("why"), open: "use" },
];
const STORAGE: Stop[] = [CHANGE,
  { chapter: "Choose", title: "Pick a recording", text: "About 18 hours each. Most hide a failure, but not all.", at: mark("samples"), open: "use" },
  { chapter: "Find", title: "Look for the odd one", text: "Three servers do the same work. Their lines should look alike.", at: mark("readings") },
  { chapter: "Find", title: "Let it check", text: "Press it. A network reads 171 sensors in your browser.", at: mark("check"), open: "go", press: mark("check") },
  { chapter: "Answer", title: "Read the answer", text: "When it happened, which part broke, and the real answer.", at: mark("answer"), open: "use" },
];
/** The pages that calculate in the browser. */
export const checksStops = (kind: CaseWords["kind"]) => (kind === "storage" ? STORAGE : CHECKS.filter((s) => kind !== "patient" || s.at !== mark("votes")));
