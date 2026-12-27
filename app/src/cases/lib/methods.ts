/** How each method works, in words and formulas.
 *  Measured numbers are written as {name} and come from results/architecture.json. The examples use invented, simple numbers. */

// Small helpers for MathML, which every modern browser draws without a package.
const i = (s: string) => `<mi>${s}</mi>`, n = (s: string) => `<mn>${s}</mn>`, o = (s: string) => `<mo>${s}</mo>`, t = (s: string) => `<mtext>${s}</mtext>`;
const row = (...parts: string[]) => `<mrow>${parts.join("")}</mrow>`, frac = (a: string, b: string) => `<mfrac>${row(a)}${row(b)}</mfrac>`;
const sub = (a: string, b: string) => `<msub>${row(a)}${row(b)}</msub>`, sup = (a: string, b: string) => `<msup>${row(a)}${row(b)}</msup>`;
const abs = (...a: string[]) => row(o("|"), ...a, o("|")), par = (...a: string[]) => row(o("("), ...a, o(")"));
const sum = (below: string) => `<munder>${o("∑")}${row(below)}</munder>`;

export interface Formula { name: string; math: string; words: string; symbols: [string, string][]; example: { given: string; sum: string; result: string } }
export interface Part { name: string; layers: string; size: string; input: string; output: string }
export interface Method { name: string; idea: string; flow: [string, string][]; parts: Part[]; formulas: Formula[] }

const robust: Formula = {
  name: "How unusual is one value? (robust z-score)", math: row(i("z"), o("="), frac(abs(i("x"), o("−"), i("m")), row(t("MAD"), o("/"), n("0.6745")))),
  words: "The distance from the usual value, counted in usual distances. One extreme value does not change what counts as usual.",
  symbols: [["x", "the value now"], ["m", "the middle value (median) of the normal time"], ["MAD", "the middle distance from m"], ["0.6745", "a fixed number that makes MAD comparable with a standard deviation"]],
  example: { given: "The value is 18, usual is 10, and the middle distance is 2.", sum: "|18 − 10| / (2 / 0.6745)", result: "2.70" },
};
const forest: Formula = {
  name: "How easily can it be separated? (Isolation Forest)", math: row(i("s"), o("="), sup(n("2"), row(o("−"), i("h"), o("/"), i("c")))),
  words: "Random cuts divide the data. Something strange stands alone after few cuts, so its score is close to 1.",
  symbols: [["h", "average number of cuts until the moment stands alone"], ["c", "number of cuts that is usual for this many values"], ["s", "score between 0 and 1"]],
  example: { given: "It stands alone after 4 cuts, and 8 cuts are usual.", sum: "2 ^ (−4 / 8)", result: "0.71" },
};
const top = (what: string, few: string): Formula => ({
  name: "From moments to one answer", math: row(i("S"), o("="), frac(n("1"), i("k")), sum(row(i("t"), o("∈"), t("top k"))), sub(i("s"), i("t"))),
  words: `The score of ${what} is the average of ${few}. A short problem is not hidden by the many normal moments around it.`,
  symbols: [["s", "score of one moment"], ["k", "how many of the highest moments count"], ["S", `score of ${what}`]],
  example: { given: "The scores are 0.1, 0.2, 2.0, 3.0 and 0.1, and the highest two count.", sum: "(2.0 + 3.0) / 2", result: "2.5" },
});
const gate: Formula = {
  name: "Score of one moment", math: row(sub(i("s"), i("t")), o("="), sub(i("a"), i("t")), o("×"), sub(i("c"), i("t"))),
  words: "The network answers two questions for each moment and multiplies the answers.",
  symbols: [["a", "how much this moment matters, between 0 and 1"], ["c", "how much it looks like a problem"], ["t", "the moment"]],
  example: { given: "The moment matters with 0.8 and looks like a problem with 2.5.", sum: "0.8 × 2.5", result: "2.0" },
};

export const METHODS = {
  rule: {
    name: "One clear rule for one machine",
    idea: "A leaking compressor must work harder to keep its pressure. So we watch one number: how much of the last hour it worked.",
    flow: [["Motor current", "all readings"], ["Working time", "of the last hour"], ["Above the limit?", "yes or no"], ["Long enough?", "not only a peak"], ["Warning", "with start and end"]],
    parts: [{ name: "Rule", layers: "no network, one limit", size: "limit {rule_limit} for {rule_hours} hour", input: "working time of the last hour", output: "warning or no warning" }],
    formulas: [
      { name: "Working time", math: row(i("w"), o("="), frac(sub(i("n"), t("working")), sub(i("n"), t("all")))), words: "The share of the readings in the last hour in which the machine was working.",
        symbols: [["w", "working time, from 0 to 1"], ["n", "number of readings in the last hour"]], example: { given: "The machine worked in 90 of 360 readings.", sum: "90 / 360", result: "0.25" } },
      { name: "Where the limit comes from", math: row(i("L"), o("="), i("u"), o("+"), i("f"), o("×"), par(i("h"), o("−"), i("u"))), words: "The limit is measured from normal weeks: the usual level, plus some steps towards the highest level that lasted.",
        symbols: [["u", "usual level in the normal weeks"], ["h", "highest level that lasted in the normal weeks"], ["f", "how strict we are; chosen on March and April"], ["L", "limit"]], example: { given: "Usual is 10, the highest lasting level was 15, and f is 2.", sum: "10 + 2 × (15 − 10)", result: "20" } }],
  },
  points: {
    name: "Five checks, and two must agree",
    idea: "Five different methods learn what is normal from the first weeks of the recording. They never see a marked problem while they learn. One method alone is often wrong, so a warning needs {votes} of them.",
    flow: [["First weeks", "learn normal"], ["Next weeks", "set the limits"], ["Five checks", "score each value"], ["Votes", "at least {votes} agree"], ["Warning", "with start and end"]],
    parts: [
      { name: "1. Usual range", layers: "one formula", size: "2 learned numbers", input: "the value", output: "distance from usual" },
      { name: "2. Look back", layers: "one formula", size: "2 learned numbers", input: "the same time on the last seven days", output: "distance from the earlier days" },
      { name: "3. Odd one out", layers: "Isolation Forest", size: "{cloud_trees} trees", input: "five simple facts about the value", output: "how easily it is separated" },
      { name: "4. Simple network", layers: "dense: {layers_dense}", size: "{size_dense} weights", input: "the values before", output: "the next value" },
      { name: "5. Pattern network", layers: "TCN: {features_tcn} features, filter length {filters_tcn}, looks only at the past", size: "{size_tcn} weights", input: "the values before", output: "the next value" }],
    formulas: [robust, forest, {
      name: "How big is the surprise? (both networks)", math: row(i("e"), o("="), i("x"), o("−"), i("p")), words: "The network says which value should come next. The surprise is then judged like a value in the first formula.",
      symbols: [["x", "the value that came"], ["p", "the value that the network expected"], ["e", "the surprise"]], example: { given: "The network expected 71 and 64 came.", sum: "64 − 71", result: "−7" } }],
  },
  beats: {
    name: "Five checks for each heartbeat",
    idea: "The signal is cut into single beats. Five methods learn the normal beats of this one person, and compare every later beat with them. A warning needs {votes} of them.",
    flow: [["Heart signal", "{heart_rate} per second"], ["Cut into beats", "one piece each"], ["Normal beats", "of this person"], ["Five checks", "score each beat"], ["Votes", "at least {votes} agree"], ["Warning", "close beats together"]],
    parts: [
      { name: "1. Usual range", layers: "one formula", size: "three simple facts", input: "one beat", output: "distance from usual" },
      { name: "2. Look back", layers: "closest normal beat", size: "the saved normal beats", input: "one beat", output: "distance from the closest one" },
      { name: "3. Odd one out", layers: "PCA, then Isolation Forest", size: "five basic shapes", input: "one beat", output: "how easily it is separated" },
      { name: "4. Simple network", layers: "dense: {layers_beat_dense}", size: "{size_beat_dense} weights", input: "one beat", output: "the same beat, drawn again" },
      { name: "5. Pattern network", layers: "1D-CNN: up to {features_beat_cnn} features, filter length {filters_beat_cnn}", size: "{size_beat_cnn} weights", input: "one beat", output: "the same beat, drawn again" }],
    formulas: [robust, forest, {
      name: "How well can it be drawn again? (both networks)", math: row(i("E"), o("="), frac(n("1"), i("n")), sum(i("i")), sup(par(sub(i("x"), i("i")), o("−"), sub(i("r"), i("i"))), n("2"))),
      words: "The network learned to draw only normal beats. A strange beat is drawn badly, so the mistake is large.",
      symbols: [["x", "the real beat, value by value"], ["r", "the beat that the network drew"], ["n", "number of values in one beat"], ["E", "average squared mistake"]], example: { given: "A tiny beat with two values: real 3 and 5, drawn 2 and 3.", sum: "((3 − 2) ^ 2 + (5 − 3) ^ 2) / 2", result: "2.5" } }],
  },
  seanet: {
    name: "SEA-Net, for a person it has never seen",
    idea: "While learning, the network is only told that a piece of five seconds contains a strange beat, never where. It has to find the place itself. The idea is from the paper SEA-Net (arXiv 2610.17939).",
    flow: [["Heart signal", "of a new person"], ["Pieces", "five seconds each"], ["Network", "looks at each moment"], ["Moment scores", "where it is"], ["Piece score", "from the highest"], ["Warning", "above the limit"]],
    parts: [{ name: "SEA-Net", layers: "4 blocks with shortcuts, {features_seanet} features, filter lengths {filters_seanet}", size: "{size_seanet} weights", input: "five seconds of the signal", output: "one score for each moment, and one for the piece" }],
    formulas: [gate, top("a piece", "its highest tenth")],
  },
  twins: {
    name: "Compare each part with its twins",
    idea: "Equal servers and disks do equal work. If one of them behaves differently from its twins, it is probably the broken one. A change that hits all of them is not enough to blame one part.",
    flow: [["{storage_sensors} sensors", "every minute"], ["Three views", "twins, past, silence"], ["Network", "one score per part"], ["Highest minutes", "average"], ["Warning", "above the limit"], ["Broken part", "the highest score"]],
    parts: [{ name: "Reader for servers and disks", layers: "two TCNs, each 3 blocks, {features_storage} features, filter lengths {filters_storage}, look only at the past", size: "{size_storage} weights", input: "three views of each sensor", output: "one score for each part and minute" }],
    formulas: [
      { name: "Difference from the twins", math: row(i("d"), o("="), sub(i("log"), n("2")), i("x"), o("−"), frac(row(sub(i("log"), n("2")), sub(i("y"), n("1")), o("+"), sub(i("log"), n("2")), sub(i("y"), n("2"))), n("2"))),
        words: "With a logarithm, “half as much” is the same step for a small and a big sensor. The program uses the natural logarithm; here we write base 2, because it is easier to read.",
        symbols: [["x", "the sensor of this part"], ["y", "the same sensor of its twins"], ["d", "0 means equal, −1 means half as much"]], example: { given: "This server writes 25, and both twins write 100.", sum: "log2(25) − (log2(100) + log2(100)) / 2", result: "−2" } },
      gate, top("a recording", "its ten highest minutes")],
  },
  general: {
    name: "One general model for any signal",
    idea: "It turns any short signal into {features} simple numbers, such as the largest jump. Many small decision trees then say if something is wrong, and which type it looks like.",
    flow: [["Any signal", "up to {most_points} points"], ["{features} numbers", "jump, slope, …"], ["Yes or no", "{trees} trees"], ["Type", "one of {types}"], ["Answer", "with a “maybe”"]],
    parts: [{ name: "Yes or no", layers: "XGBoost, trees with {depth} levels", size: "{trees} trees", input: "{features} numbers", output: "chance of a problem, limit {yes_limit}" },
      { name: "Type", layers: "XGBoost, trees with {depth} levels", size: "{type_trees} trees", input: "{features} numbers", output: "one of {types} types" }],
    formulas: [{ name: "From trees to a chance", math: row(i("p"), o("="), frac(n("1"), row(n("1"), o("+"), sup(i("e"), row(o("−"), i("F")))))), words: "Each tree adds a small number. The sum becomes a chance between 0 and 1.",
      symbols: [["F", "the sum of all trees"], ["e", "the number 2.718…"], ["p", "chance of a problem"]], example: { given: "The sum of the trees is 2.", sum: "1 / (1 + exp(−2))", result: "0.88" } },
      { name: "Is the test fair? (balanced accuracy)", math: row(i("B"), o("="), frac(row(i("f"), o("+"), par(n("1"), o("−"), i("a"))), n("2"))), words: "Problems and normal signals count the same. Guessing gives 0.50.",
        symbols: [["f", "share of the problems that were found"], ["a", "share of the normal signals that raised a false alarm"], ["B", "balanced accuracy"]], example: { given: "It finds 0.80 of the problems and raises a false alarm for 0.10 of the normal signals.", sum: "(0.80 + (1 − 0.10)) / 2", result: "0.85" } }],
  },
} satisfies Record<string, Method>;
export type MethodId = keyof typeof METHODS;

export const MONEY: Formula = {
  name: "What a stop would cost (estimate)", math: row(i("C"), o("="), i("h"), o("×"), i("p"), o("+"), i("r")), words: "The prices are yours. Until you enter them, the app uses example prices and says so.",
  symbols: [["h", "length of an emergency stop in hours"], ["p", "loss for each hour"], ["r", "price of the emergency repair"], ["C", "cost at risk"]], example: { given: "A stop of 3 hours, 100 for each hour, and 50 for the repair.", sum: "3 × 100 + 50", result: "350" },
};
export const PLACE = forest;
export const RANGE: Formula = {
  name: "How wide is the range?", math: row(t("range"), o("="), i("m"), o("±"), i("q")), words: "The width comes from earlier forecasts whose mistakes are already known, not from the model itself. The real range can be wider on one side; the example keeps both sides equal.",
  symbols: [["m", "the forecast"], ["q", "the size that most earlier mistakes stayed below"]], example: { given: "The forecast is 40, and most earlier mistakes were below 6. This is the upper end.", sum: "40 + 6", result: "46" },
};
