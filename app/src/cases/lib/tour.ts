/** The guide tour: where to go, what to point at, and what to say. */
import { FIRST, caseLink } from "./domains";

export interface Stop { title: string; text: string; link: string; /** what is marked on the page */ at: string }
export const TOUR: Stop[] = [
  { title: "Choose a problem", text: "This button opens the list of fields and problems. We start with a train compressor that had an air leak.", link: caseLink(FIRST), at: ".case" },
  { title: "Past, Current, Future", text: "The same three views for every problem. Past shows what was recorded. Current plays a recording as if a sensor sent it. Future shows a forecast with its past mistakes.", link: caseLink(FIRST), at: ".phases" },
  { title: "Look into the chart", text: "Yellow is a warning, the dark bar below is a failure that was really reported. Drag over the chart to mark a stretch, then press “Investigate”.", link: caseLink(FIRST), at: ".chart" },
  { title: "Read the answer", text: "What to do comes first, then cost, time, place and reason. The cost is an estimate, and a possible cause is only a guess.", link: caseLink(FIRST), at: ".card" },
  { title: "Say if it was right", text: "Mark a warning as a real problem or a false alarm. The Proof page counts your marks.", link: caseLink(FIRST), at: ".marks" },
  { title: "Can you trust it?", text: "Here are all our test results, also the failures. “How it works” at the top explains each method.", link: "#/proof", at: ".verdicts" },
  { title: "Try your own data", text: "Choose a CSV file with times and numbers. It is checked in your browser and is not sent anywhere.", link: "#/own", at: ".upload" },
];
