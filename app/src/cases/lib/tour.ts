/** The guide tour for the chosen problem: where to go, what to point at, and what to say. */
import { caseLink } from "./domains";

export interface Stop { title: string; text: string; link: string; /** what is marked on the page */ at: string }
/** A problem without a warning has nothing to mark as right or wrong. */
export function tourOf(id: string, warned: boolean): Stop[] {
  const link = caseLink(id);
  return [
    { title: "Your problem", text: "This is the problem you look at now. Press the button to choose another one.", link, at: ".case" },
    { title: "Watch the data fall", text: `Data falls like rain through the nets, and each net is one check. A grey net does not fit this problem. Red balls are real problems. ${warned ? "Click the thinking cloud to see what happened, a possible cause and what to do." : "Here the red ball falls through: our method missed this problem."}`, link, at: ".nets" },
    { title: "Look into the chart", text: `${warned ? "Yellow is a warning, the dark bar below is a real problem." : "The dark bar below is a real problem."} Drag over the chart to mark a stretch, then press “Investigate”.`, link, at: ".chart" },
    ...(warned ? [
      { title: "Read the answer", text: "What to do comes first, then place and reason. A cost is an estimate, and a possible cause is only a guess.", link, at: ".card" },
      { title: "Say if it was right", text: "Mark a warning as a real problem or a false alarm. The page “Can I trust it?” counts your marks.", link, at: ".marks" }] : []),
    { title: "Four views of the same problem", text: "Past shows what was recorded. Current plays it as if a sensor sent it. Future shows a forecast. Checks lets you change the settings. A grey one does not fit this problem.", link, at: ".phases" },
    { title: "Can you trust it?", text: "Here are all our test results, also the failures. “How it works” at the top explains each method.", link: "#/proof", at: ".verdicts" },
    { title: "Try your own data", text: "Choose a CSV file with times and numbers. It is checked in your browser and is not sent anywhere.", link: "#/own", at: ".upload" },
  ];
}
