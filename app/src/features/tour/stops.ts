/** What the guide shows, in the order in which somebody needs it. At most 14 words for each stop. */
import type { CaseWords } from "../../catalog/checks";
import { architectureLink, caseLink, findCase } from "../../catalog/domains";

export interface Stop {
  title: string; text: string;
  /** what gets the light */ at: string; /** a large picture: all of it is lit, and the card stands in its empty corner */ whole?: boolean; /** the page it is on */ link?: string;
  /** what "Next" presses for the visitor */ press?: string;
  /** pressed once when the place is not there yet */ before?: string; /** pressed once when it is in the way */ shut?: string; /** the question at the end: play, details, or stop here */ ask?: boolean;
}

/** The popup shows the first two stops of the guide: the dataset and the problem. */
export const BEFORE = 2;

/** Problems that the five voting checks look at. For the others, the heartbeats are the example of a vote. */
const VOTING = ["heart", "machine", "server", "taxi"];

/** The guide for a picked problem: the whole picture, the way to its answer, and the models that vote. Then it asks what comes next. */
export function guideOf(id: string, { warned }: { /** there is a warning to look at */ warned: boolean }): Stop[] {
  const found = findCase(id), link = caseLink(id), votes = VOTING.includes(found?.one.checks?.id ?? "");
  return [
    { title: "The whole picture", text: "Your problem is on the wheel. A model learns, then turns data into answers.", link: "#/", at: ".map-grid", whole: true },
    { title: "Your problem", text: "This is what you picked. Change the dataset or the problem here, anytime.", link, at: ".case" },
    { title: "Past, present, future", text: "History shows saved data. Live replays it. Future is a forecast.", link, at: ".phases" },
    { title: "The anomalies", text: warned ? "Every anomaly is listed here. The selected one is shown in the chart." : "Our method missed this one. The chart shows where it was.", link, at: ".finds" },
    { title: "See it in the readings", text: "Here you choose a reading, a time, and a zoom. The chart follows.", link, at: ".signal > .panel" },
    { title: "Investigate", text: "This button explains the anomaly. Press Next, and we ask for you.", link, at: ".signal .panel-foot", press: ".investigate" },
    { title: "Read the answer", text: warned ? "What it is, the possible cause, and why we think so." : "What the data says, and that our method did not see it.", link, at: ".answer > section", before: ".investigate" },
    { title: warned ? "Which models caught it?" : "Did a model catch it?", text: warned ? "Each net is one model. A red ball in it is a caught anomaly." : "Each net is one model. A red ball on the ground was missed.", link, at: ".nets", whole: true },
    { title: "How it works", text: "Every kind of data has its own models. This page shows all of them.", link: architectureLink(), at: ".fields", whole: true },
    { title: "Watch the models vote", text: votes ? "Five checks look at your data at the same time. Two must agree." : "Heartbeats are a good example. Five checks look together. Two must agree.", link: architectureLink(votes ? found!.domain.id : "heart"), at: ".votes-scene .stage", whole: true, before: ".which button" },
    { title: "What do you want to do next?", text: "Pick a problem and try it yourself, or see more details first.", at: "", ask: true },
  ];
}

/** Only for visitors who ask for more. */
export function detailsOf(id: string, { warned, wide }: { warned: boolean; wide: boolean }): Stop[] {
  const link = caseLink(id), model = architectureLink(findCase(id)?.domain.id);
  return [
    { title: "The model for your problem", text: "Watch how it gets its answer, step by step.", link: model, at: ".stage", whole: true },
    { title: "Two films", text: "“In use” finds the problem. “Learning” shows the training.", link: model, at: ".scenes" },
    ...(wide ? ([
      { title: "Go deeper", text: "Every plus opens the step behind it. Next opens this one.", link: model, at: ".stage .plus", press: ".stage .plus", shut: ".sheet-close" },
      { title: "The real numbers", text: "This is what the model calculated here, step by step.", link: model, at: ".sheet", before: ".stage .plus" }] satisfies Stop[]) : []),
    { title: "The whole recording", text: warned ? "Yellow is our warning. The dark bar is a real problem." : "The dark bar is the real problem. No yellow: no warning.", link, at: ".bench .strip" },
    { title: "Can you trust it?", text: "All our test results are here, also the failures.", link: "#/proof", at: ".verdicts" },
    { title: "Now your data", text: "Choose a CSV file. It stays in your browser.", link: "#/own", at: ".upload" },
  ];
}

const mark = (name: string) => `[data-tour~="${name}"]`;
const CHANGE: Stop = { title: "Start here", text: "Switch the dataset or the problem with this button.", at: mark("case") };
const CHECKS: Stop[] = [CHANGE,
  { title: "The short result", text: "What was checked, what was caught, and what was wrong.", at: mark("numbers") },
  { title: "Each net is one check", text: "Each box turns one check off. Then more falls through.", at: mark("nets") },
  { title: "Strict or sensitive", text: "How many checks must agree? Fewer finds more, with more false alarms.", at: mark("votes") },
  { title: "See where it happened", text: "Yellow marks are alerts. Later, a click opens one.", at: mark("chart") },
  { title: "Pick one", text: "Every alert is here, also false alarms and missed problems.", at: mark("alerts") },
  { title: "Read the reason", text: "What was expected, and what came instead.", at: mark("why") },
];
const STORAGE: Stop[] = [CHANGE,
  { title: "Pick a recording", text: "About 18 hours each. Most hide a failure, but not all.", at: mark("samples") },
  { title: "Look for the odd one", text: "Three servers do the same work. Their lines should look alike.", at: mark("readings") },
  { title: "Let it check", text: "Next starts it. A network reads 171 sensors in your browser.", at: mark("check"), press: mark("check") },
  { title: "Read the answer", text: "When it happened, which part broke, and the real answer.", at: mark("answer") },
];
/** The pages that calculate in the browser. */
export const checksStops = (kind: CaseWords["kind"]) => (kind === "storage" ? STORAGE : CHECKS.filter((s) => kind !== "patient" || s.at !== mark("votes")));
