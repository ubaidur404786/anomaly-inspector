/** What the drawings of the models show. Every picture, line and result comes from cases/layers.json: our trained models, run once on a real recording.
 *  Only the plan of a model is typed here. tests/figures.test.ts counts its weights and compares them with the real files. */

/** A table of numbers as small grey steps: 0 is the lowest, 255 the highest. `real` is the size before we made it smaller. */
export interface Shot { rows: number; columns: number; real: [number, number]; low: number; high: number; data: string }
interface Asked { name: string; value: number; limit: number; yes: boolean }
interface Forest { trees: number; lengths: number[]; usual: number; score: number; limit: number; asked: Asked[]; facts: [string, number][] }
interface Guess { when: number; minutes: number; past: number[]; came: number; input: number[]; maps: Record<string, Shot>; expected: number; score: number; limit: number }
interface Redraw { input: number[]; drawn: number[]; normal: number[]; normalDrawn: number[]; maps: Record<string, Shot>; score: number; normalScore: number; limit: number }
interface Points { forest: Forest & { when: number; past: number[]; came: number }; dense: Guess; tcn: Guess }
interface Shape { width: number; heads: number; blocks: number; inside: number }
export interface Layers {
  server: Points; machine: Points; taxi: Points;
  beat_dense: Redraw; beat_cnn: Redraw; beat_forest: Forest & { input: number[] };
  seanet: { input: number[]; maps: Record<string, Shot>; gate: number[]; class: number[]; moments: number[]; top: number[]; strange: number[]; score: number; limit: number };
  twins: { maps: Record<string, Shot>; views: number[][]; gate: number[]; scores: number[][]; highest: number[]; broken: number; sensors: number; minutes: number; truth: [number, number]; top: number[] };
  rule: { motor: number[]; motorCalm: number[]; working: number[]; share: number; shareCalm: number; line: (number | null)[]; limit: number; usual: number; hours: number; raised: number; readings: number };
  trees: { signal: number[]; features: [string, number][]; strong: string[]; asked: Asked[]; leaf: number; sums: number[]; total: number; chance: number; limit: number; types: [string, number][]; title: string };
  forecast: { context: number[]; truth: number[]; patch: number; patches: number; maps: Record<string, Shot>; levels: number[]; quantiles: Record<string, number[]>; ahead: number; minutes: number; shape: Shape };
  writer: { facts: Record<string, string>; reply: string; shown: string; before: string[]; next: string; tokens: number; ids: number[]; choices: [string, number][]; looks: [string, number][]; maps: Record<string, Shot>; shape: Shape & { words: number } };
}

export type Line = { values: (number | null)[]; look?: "pen" | "soft" | "hot" | "good"; from?: number; of?: number; name?: string };
export type Art =
  | { kind: "map"; shot: Shot; /** sheets behind the first one */ deep?: number }
  | { kind: "cells"; shot: Shot }
  | { kind: "lines"; lines: Line[]; limit?: number; marks?: [number, number][]; cuts?: number; band?: [number[], number[], number, number] }
  | { kind: "bars"; bars: { name: string; value: number; text?: string; hot?: boolean }[]; limit?: number }
  | { kind: "path"; asked: Asked[]; end: string }
  | { kind: "many"; values: number[]; usual: number }
  | { kind: "words"; words: string[]; small?: string[]; last?: string }
  | { kind: "result"; big: string; small: string; good?: boolean };
/** One layer. `op` is the work on the arrow before it. */
export interface Layer { name: string; shape: string; op?: string; art: Art; does: string; out: string }
export type Kind = "conv" | "dense" | "norm" | "act" | "look" | "add" | "drop";
export type Box = { text: string; kind: Kind } | { split: string[]; kind: Kind };
export interface Inside { title: string; times: string; boxes: Box[]; /** shortcuts: from before box a to the sum at box b */ jumps: [number, number][]; text: string }
export interface Figure { id: string; name: string; example: string; layers: Layer[]; jumps?: [number, number][]; inside?: Inside; /** the tree of the pattern network */ fan?: { gaps: number[]; length: number; maps: Shot[] }; looks?: { title: string; text: string; shot: Shot; from: string; to: string } }

const size = (s: Shot) => `${s.real[0]} × ${s.real[1].toLocaleString("en")}`;
const n = (v: number, digits = 2) => v.toLocaleString("en", { maximumFractionDigits: digits });
const times = (score: number, limit: number) => `${n(score / limit, score / limit < 10 ? 1 : 0)} times the limit`;
export const TITLES = { server: "cloud server", machine: "machine temperature", taxi: "city taxis" };
export type Recording = keyof typeof TITLES;

const forestLayers = (f: Forest, first: Layer): Layer[] => [first,
  { name: "Simple facts", shape: `${f.facts.length} numbers`, op: "count", art: { kind: "words", words: f.facts.map(([name]) => name), small: f.facts.map(([, v]) => n(v)) }, does: "Code turns the moment into a few simple numbers.", out: "One row of numbers. The trees see only these." },
  { name: "One tree", shape: `${f.asked.length} questions`, op: "ask", art: { kind: "path", asked: f.asked, end: "alone" }, does: "Every tree asks random questions: is this number below a random limit? It asks until the moment stands alone. This is one of the trees where that was quick.", out: `Alone after only ${f.asked.length} questions. Normal moments have many neighbours and need more.` },
  { name: "All trees", shape: `${f.trees} trees`, op: "repeat", art: { kind: "many", values: f.lengths, usual: f.usual }, does: "Each bar is one tree, and its height is the number of questions. The line is the usual number.", out: "The average over all trees." },
  { name: "Score", shape: "1 number", op: "average", art: { kind: "result", big: n(f.score, 2), small: `limit ${n(f.limit, 2)}`, good: f.score <= f.limit }, does: "Few questions give a score close to 1.", out: f.score > f.limit ? "Above the limit, so this check votes for a warning." : "Below the limit, so this check does not vote. The other checks decide." }];

const guessIn = (g: Guess): Layer => ({ name: "The values before", shape: `1 × ${g.input.length}`, art: { kind: "lines", lines: [{ values: g.input }] }, does: `The last ${g.input.length} values, one every ${g.minutes} minutes. We subtract their middle and divide by the usual spread, so the level does not matter.`, out: "One line of numbers." });
const guessOut = (g: Guess): Layer => ({ name: "Next value", shape: "1 number", op: "Linear", art: { kind: "result", big: n(g.expected, 1), small: `came: ${n(g.came, 1)}`, good: g.score <= g.limit }, does: "The last layer says which value should come next. Then code compares it with the value that really came.", out: `Expected ${n(g.expected, 1)}, but ${n(g.came, 1)} came. The surprise is ${times(g.score, g.limit)}.` });

function points(all: Layers, key: Recording): Figure[] {
  const { forest: f, dense: d, tcn: t } = all[key], example = `Example: ${TITLES[key]}, the most surprising moment inside a marked problem of the test part, `;
  const when = example + new Date(d.when).toLocaleString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + ".";
  return [
    { id: "forest", name: "Odd one out", example: when, layers: forestLayers(f, { name: "One moment", shape: "with its past", art: { kind: "lines", lines: [{ values: [...f.past, f.came] }] }, does: "The value now, at the right end, and the values before it.", out: `The value now is ${n(f.came)}.` }) },
    { id: "dense", name: "Simple network", example: when, layers: [guessIn(d),
      { name: "Layer 1", shape: `${d.maps.relu.real[0]} neurons`, op: "Linear + ReLU", art: { kind: "cells", shot: d.maps.relu }, does: "Every neuron looks at all values before, each with its own weights, and adds them up. ReLU turns everything below zero into zero.", out: "One number for each neuron. Dark means a strong answer." },
      { name: "Layer 2", shape: `${d.maps.relu_1.real[0]} neurons`, op: "Linear + ReLU", art: { kind: "cells", shot: d.maps.relu_1 }, does: "The same once more, with fewer neurons. They combine the answers of the first layer.", out: "A short summary of the past." }, guessOut(d)] },
    { id: "tcn", name: "Pattern network", example: when, layers: [guessIn(t),
      { name: "Start", shape: size(t.maps.conv1d), op: "Conv 1", art: { kind: "map", shot: t.maps.conv1d, deep: 3 }, does: "Each value becomes a row of features: the same value, with different weights.", out: "A table: one line for each feature, one column for each moment." },
      ...TCN.gaps.map((gap, i): Layer => { const shot = t.maps[["add_20", "add_37", "add_54", "add_71", "add_88", "add_105"][i]];
        return { name: `Block ${i + 1}`, shape: size(shot), op: `gap ${gap}`, art: { kind: "map", shot, deep: 3 }, does: `Filters of length ${TCN.filter} look at this moment and at two earlier ones, ${gap} and ${2 * gap} steps back. The input is added again, so nothing gets lost.`, out: `Now each moment knows the last ${1 + 2 * TCN.gaps.slice(0, i + 1).reduce((a, b) => a + b, 0)} values.` }; }),
      { name: "Last moment", shape: `${t.maps.select.real[0]} features`, op: "take last", art: { kind: "cells", shot: t.maps.select }, does: "Only the last column is used, because it has seen the whole past.", out: "One number for each feature." }, guessOut(t)],
      jumps: TCN.gaps.map((_, i) => [i + 1, i + 2]),
      inside: { title: "Inside one block", times: `${TCN.gaps.length} ×`, boxes: [{ text: `Conv ${TCN.filter} with gap`, kind: "conv" }, { text: "ReLU", kind: "act" }, { text: "+", kind: "add" }], jumps: [[0, 2]], text: "The gap doubles from block to block. The filter never looks at later values." },
      fan: { gaps: TCN.gaps, length: t.input.length, maps: ["conv1d", "add_20", "add_37", "add_54", "add_71", "add_88", "add_105"].map((k) => t.maps[k]) } },
  ];
}

function redraw(b: Redraw, id: string, name: string, middle: Layer[], more: Partial<Figure> = {}): Figure {
  return { id, name, example: "Example: the one strange beat of a calm heart (MIT-BIH, recording 100). The network learned only normal beats of this person.", ...more, layers: [
    { name: "One beat", shape: `1 × ${b.input.length}`, art: { kind: "lines", lines: [{ values: b.input }] }, does: "One heartbeat, cut out of the signal, without its middle value.", out: "One line of numbers." }, ...middle,
    { name: "Drawn again", shape: `1 × ${b.drawn.length}`, op: middle.at(-1)!.art.kind === "cells" ? "Linear" : "Up ×2, Conv 7", art: { kind: "lines", lines: [{ values: b.input, look: "soft", name: "real" }, { values: b.drawn, look: "hot", name: "drawn" }] }, does: "The network tries to draw the same beat from its short code. Grey is the real beat, red is the drawing.", out: "It can only draw what it knows: normal beats." },
    { name: "Mistake", shape: "1 number", op: "compare", art: { kind: "result", big: n(b.score, 0), small: `limit ${n(b.limit, 1)}`, good: b.score <= b.limit }, does: "The average squared distance between the two lines.", out: `${n(b.score, 0)} for this beat. A normal beat of the same person has ${n(b.normalScore, 1)}.` }] };
}
const cells = (name: string, shot: Shot, op: string, does: string, out: string): Layer => ({ name, shape: `${shot.real[0]} neurons`, op, art: { kind: "cells", shot }, does, out });
const sheet = (name: string, shot: Shot, op: string, does: string, out: string, deep = 3): Layer => ({ name, shape: size(shot), op, art: { kind: "map", shot, deep }, does, out });

const beats = ({ beat_forest: f, beat_dense: d, beat_cnn: c }: Layers): Figure[] => [
  { id: "forest", name: "Odd one out", example: "Example: the one strange beat of a calm heart (MIT-BIH, recording 100).", layers: forestLayers(f, { name: "One beat", shape: `1 × ${f.input.length}`, art: { kind: "lines", lines: [{ values: f.input }] }, does: "One heartbeat. Five basic shapes of normal beats (PCA) are laid on it.", out: "How much of each shape is in it, and what is left over." }) },
  redraw(d, "dense", "Simple network", [
    cells("Layer 1", d.maps.relu, "Linear + ReLU", "Every neuron looks at the whole beat.", "One number for each neuron."),
    cells("Code", d.maps.linear_1, "Linear", "The narrow middle. The whole beat must fit into these few numbers, so there is only room for what is usual.", "A very short description of the beat."),
    cells("Layer 3", d.maps.relu_1, "Linear + ReLU", "The way back begins: from the code to more numbers.", "One number for each neuron.")]),
  redraw(c, "cnn", "Pattern network", [
    sheet("Layer 1", c.maps.relu, "Conv 7, step 2", "Short filters move over the beat and look for small shapes, such as a rise or a peak.", "Half as long, with more features."),
    sheet("Layer 2", c.maps.relu_1, "Conv 7, step 2", "Filters over the answers of the first layer. They see longer shapes.", "Half as long again."),
    sheet("Layer 3", c.maps.relu_2, "Conv 7, step 2", "The same again, over a still longer part of the beat.", "Short and rich."),
    cells("Code", c.maps.linear, "Linear", "The narrow middle. The whole beat must fit into these few numbers.", "A very short description of the beat."),
    sheet("Layer 5", c.maps.view_2, "Linear + ReLU", "From the code back to a table.", "The way back begins."),
    sheet("Layer 6", c.maps.relu_4, "Up ×2, Conv 7", "Make it twice as long, then smooth it with filters.", "Longer, with fewer secrets."),
    sheet("Layer 7", c.maps.relu_5, "Up ×2, Conv 7", "The same again.", "Almost a beat.")]),
];

const three = (c: { filters: number[] }): Box => ({ split: c.filters.map((k) => `Conv ${k}`), kind: "conv" });
const unit = (c: { filters: number[]; width: number; narrow: number }): Box[] => [three(c), { text: "+", kind: "add" }, { text: `Conv 1, ${c.width} → ${c.narrow}`, kind: "conv" }, { text: `Conv 1, ${c.narrow} → ${c.width}`, kind: "conv" }, { text: "BatchNorm", kind: "norm" }, { text: "ReLU", kind: "act" }];

function seanet({ seanet: s }: Layers): Figure {
  const seconds = 5, per = s.moments.length / seconds, high = Math.min(...s.top.map((t) => s.moments[Math.floor(t / 5)] ?? Infinity));
  return { id: "seanet", name: "SEA-Net", example: "Example: five seconds of a person that the network has never seen (MIT-BIH). The yellow parts hold beats that two doctors marked as strange.", jumps: SEANET.gaps.map((_, i) => [i + 1, i + 2]), layers: [
    { name: "Heart signal", shape: "1 × 900", art: { kind: "lines", lines: [{ values: s.input }], marks: s.strange.map((t) => [(t - 0.3) / seconds, (t + 0.35) / seconds]) }, does: "Five seconds of the signal. All people get the same middle and the same size.", out: "One line of numbers. The network never sees the yellow marks." },
    sheet("Start", s.maps.conv1d, `Conv ${SEANET.start}`, "Many filters look for small shapes.", "A table: one line for each feature, one column for each moment."),
    ...SEANET.gaps.map((gap, i) => sheet(`Block ${i + 1}`, s.maps[["relu_2", "relu_5", "relu_8", "relu_11"][i]], `gap ${gap}`, `Short, middle and long filters look at the same time, with gap ${gap}. The input is added again.`, "The same size, but each moment knows more about its surroundings.")),
    { name: "Two questions", shape: "2 × 900", op: "2 heads", art: { kind: "lines", lines: [{ values: s.class, name: "looks strange" }, { values: s.gate.map((g) => g * Math.max(...s.class) * 0.4), look: "good", name: "matters" }] }, does: "For each moment: does it look strange (blue), and does it matter (green, from 0 to 1, drawn in its own size)?", out: "Two numbers for each moment." },
    { name: "Moment scores", shape: "1 × 900", op: "multiply", art: { kind: "lines", lines: [{ values: s.moments }], limit: high, marks: s.strange.map((t) => [Math.max(0, t * per - 0.3 * per) / s.moments.length, (t * per + 0.35 * per) / s.moments.length]) }, does: "Both answers multiplied. The line marks where the highest tenth begins.", out: "The place of the problem, although nobody ever told the network the place." },
    { name: "Piece score", shape: "1 number", op: "top tenth", art: { kind: "result", big: n(s.score, 1), small: `limit ${n(s.limit, 1)}`, good: s.score <= s.limit }, does: "The average of the highest tenth of all moments.", out: `${times(s.score, s.limit)}: a warning.` }],
    inside: { title: "Inside one block", times: "2 ×", boxes: unit(SEANET), jumps: [], text: "This row runs twice in each block. Then the input of the block is added, and one more ReLU follows. The narrow middle saves weights." } };
}

function twins({ twins: t }: Layers): Figure {
  const at = (m: number) => m / t.minutes, truth: [number, number][] = [[at(t.truth[0]), at(t.truth[1])]], where = t.maps.clamp.real[0];
  return { id: "twins", name: "Storage reader", example: `Example: a storage system with three servers. The network of server ${t.broken} was made slow on purpose (yellow). This recording was part of the locked test.`, jumps: TWINS.gaps.map((_, i) => [i + 2, i + 3]), layers: [
    { name: "Three views", shape: `3 × ${t.sensors} sensors`, art: { kind: "lines", lines: [{ values: t.views[0] }, { values: t.views[1], look: "good" }, { values: t.views[2], look: "soft" }], marks: truth }, does: "Shown for one sensor, the processor of the broken server: compared with its twins (blue), with its own past (green), and is it silent (grey)?", out: `${t.sensors} sensors with three views are ${where} lines.` },
    sheet("All sensors", t.maps.clamp, "stack", "All views of all sensors of this server, below each other.", "One column for each minute."),
    sheet("Start", t.maps.relu, "Conv 1 + ReLU", "Mixes the sensors into fewer features.", "A shorter table."),
    ...TWINS.gaps.map((gap, i) => sheet(`Block ${i + 1}`, t.maps[["relu_2", "relu_4", "relu_6"][i]], `gap ${gap}`, `Three filter lengths at the same time, with gap ${gap}. They look only at the past.`, "The same size, but each minute knows more about the time before.")),
    { name: "Minute scores", shape: `3 × ${t.minutes.toLocaleString("en")}`, op: "gate × score", art: { kind: "lines", lines: t.scores.map((values, i) => ({ values, look: i + 1 === t.broken ? "hot" : "soft", name: `server ${i + 1}` })), marks: truth }, does: "The same network reads every server, one after the other. Red is the broken one, grey are its twins.", out: "One score for each server and minute." },
    { name: "Highest minutes", shape: "3 numbers", op: "top 10", art: { kind: "bars", bars: t.highest.map((value, i) => ({ name: `Server ${i + 1}`, value, hot: i + 1 === t.broken })) }, does: "The average of the ten highest minutes of each server.", out: `Server ${t.broken} is the most suspicious one, and this was right.` }],
    inside: { title: "Inside one block", times: `${TWINS.gaps.length} ×`, boxes: [...unit(TWINS), { text: "+", kind: "add" }, { text: "ReLU", kind: "act" }], jumps: [[0, 6]], text: "The block of SEA-Net, but it never looks at later minutes. Servers and disks have their own reader with this plan." } };
}

const rule = ({ rule: r }: Layers): Figure => ({ id: "rule", name: "The rule", example: "Example: the train compressor on 18 April 2020, a day with a reported air leak. This day was used to choose the rule, so it is no test.", layers: [
  { name: "Motor current", shape: `${r.readings} readings`, art: { kind: "lines", lines: [{ values: r.motor.map((v) => v), look: "hot", name: "leak" }, { values: r.motorCalm, look: "soft", name: "normal" }] }, does: "One hour of the motor. Grey is the same hour on a normal day, for comparison.", out: "One reading about every ten seconds." },
  { name: "Working?", shape: "yes or no", op: "per reading", art: { kind: "bars", bars: [{ name: "Leak day", value: r.share, text: `${r.share}%`, hot: true }, { name: "Normal day", value: r.shareCalm, text: `${r.shareCalm}%` }] }, does: "The machine itself reports if it is pumping air. Code counts these readings.", out: "The share of the hour in which it worked." },
  { name: "Share of the hour", shape: "over 3 days", op: "repeat", art: { kind: "lines", lines: [{ values: r.line }], limit: r.limit }, does: "The same number again and again, always for the last hour. The gaps are pauses of the recorder.", out: `Usual is ${n(r.usual)}%. The red line is the limit, ${n(r.limit)}%.` },
  { name: "Long enough?", shape: `${r.hours} hour`, op: "above limit", art: { kind: "result", big: "Warning", small: `over ${n(r.limit)}%`, good: false }, does: "A short peak is normal. Only a level that stays above the limit counts.", out: "A warning with a start and an end." }] });

const trees = ({ trees: t }: Layers): Figure => { const value = Object.fromEntries(t.features), over = t.chance > t.limit; return { id: "trees", name: "General model", example: `Example: ${t.title}, a short example of the field “More fields”. The names of the numbers are the names in our code.`, layers: [
  { name: "Any signal", shape: `${t.signal.length} points`, art: { kind: "lines", lines: [{ values: t.signal }] }, does: "A short piece of any signal. Its unit does not matter.", out: "One line of numbers." },
  { name: "Simple numbers", shape: `${t.features.length} numbers`, op: "formulas", art: { kind: "words", words: t.strong.slice(0, 6), small: t.strong.slice(0, 6).map((k) => n(value[k])) }, does: "Formulas describe the signal: jumps, slope, repeats and more. Shown are the ones that moved this answer most.", out: "One row of numbers, always equally long." },
  { name: "One tree", shape: `${t.asked.length} questions`, op: "ask", art: { kind: "path", asked: t.asked, end: `${t.leaf > 0 ? "+" : ""}${n(t.leaf)}` }, does: "A tree asks one question after the other: is this number below the limit? This is the first tree.", out: `At the end stands a small number: ${n(t.leaf, 3)}.` },
  { name: "All trees", shape: `${t.sums.length} trees`, op: "add up", art: { kind: "lines", lines: [{ values: t.sums }] }, does: "Every tree corrects the ones before it. The line is the sum after each tree.", out: `The sum of all trees is ${n(t.total)}.` },
  { name: "Problem?", shape: "0 to 1", op: "sigmoid", art: { kind: "result", big: n(t.chance, 3), small: `limit ${t.limit}`, good: !over }, does: "The sum becomes a number between 0 and 1.", out: over ? "Above our limit: a warning." : "It stays below our strict limit, so there is no warning." },
  { name: "Which type?", shape: "best 3", op: "2nd model", art: { kind: "bars", bars: t.types.map(([name, value], i) => ({ name, value, text: `${Math.round(value * 100)}%`, hot: i === 0 })) }, does: "A second model with the same plan gives a number to each type. The app asks it only when there is a warning.", out: "The most likely types." }] }; };

function forecast({ forecast: f }: Layers): Figure {
  const past = f.context.slice(-3 * f.truth.length), all = past.length + f.truth.length, q = f.quantiles;
  return { id: "forecast", name: "Forecast", example: "Example: a forecast for the cloud server. Chronos-2-small is a ready model of Amazon. We did not train it.", layers: [
    { name: "Readings before", shape: `1 × ${f.context.length}`, art: { kind: "lines", lines: [{ values: f.context }], cuts: f.patches }, does: `The history, one value every ${f.minutes} minutes. It is cut into patches of ${f.patch} values, like a sentence into words.`, out: `${f.patches} patches.` },
    sheet("Patches as rows", f.maps.embedded, "embed", "Each patch becomes a long row of features, the language of the model.", "One column for each patch."),
    sheet("After block 1", f.maps.block1, `+ ${f.ahead} empty`, `Empty patches for the future and one help patch join. Attention lets every patch look at all the others.`, "The empty patches begin to fill."),
    sheet("After block 3", f.maps.block3, "2 blocks", "The same work again, with other weights.", "Each patch knows more about the whole history."),
    sheet("After block 6", f.maps.block6, "3 blocks", "The last block.", "The last columns now hold the future."),
    { name: "What comes next", shape: `${f.levels.length} × ${f.truth.length}`, op: "Linear", art: { kind: "lines", lines: [{ values: past, of: all }, { values: f.truth, look: "soft", from: past.length, of: all, name: "real" }, { values: q["0.5"], look: "hot", from: past.length, of: all, name: "forecast" }], band: [q["0.1"], q["0.9"], past.length, all] }, does: "For every step not one value, but several: a low one, a middle one, a high one. Red is the middle, grey is what really came.", out: "The app uses only the middle. Its range comes from earlier mistakes, not from the model." }],
    inside: { title: "Inside one block (a transformer)", times: `${f.shape.blocks} ×`, boxes: [{ text: "LayerNorm", kind: "norm" }, { text: `Attention over time, ${f.shape.heads} heads`, kind: "look" }, { text: "+", kind: "add" }, { text: "LayerNorm", kind: "norm" }, { text: "Attention over sensors", kind: "look" }, { text: "+", kind: "add" }, { text: "LayerNorm", kind: "norm" }, { text: `Linear ${f.shape.width} → ${f.shape.inside} → ${f.shape.width}`, kind: "dense" }, { text: "+", kind: "add" }], jumps: [[0, 2], [3, 5], [6, 8]], text: "We give it one sensor at a time, so the attention over sensors has nothing to compare here." },
    looks: { title: "Who looks at whom?", text: "The real attention of the last block, as an average of its heads. Each line is one patch, and dark places are the patches it looks at. The last lines are the future, and the dark column is the help patch.", shot: f.maps.attention, from: "this patch", to: "looks at" } };
}

function writer({ writer: w }: Layers): Figure {
  const seen = w.before.map((b) => b.trim() || "␣");
  return { id: "writer", name: "Writer", example: "Example: the text for a warning of the cloud server. The sensor has a short stand-in name, and code puts the real name in later.", layers: [
    { name: "Facts", shape: `${Object.keys(w.facts).length} facts`, art: { kind: "words", words: ["usual", "peak", "now", "hours_lasting"], small: ["usual", "peak", "now", "hours_lasting"].map((k) => w.facts[k]) }, does: "Code found these numbers. The model gets them together with a short order: describe what happened, name no cause.", out: "A text with facts." },
    { name: "Word pieces", shape: `${w.tokens} pieces`, op: "cut", art: { kind: "words", words: seen.slice(-6), small: w.ids.slice(-6).map(String), last: "?" }, does: "The text is cut into pieces, and each piece has a number. Shown are the last pieces of the answer so far.", out: "A row of numbers. The model must find the next piece." },
    sheet("Pieces as rows", w.maps.embedded, "embed", "Each piece becomes a long row of features. Shown are the last pieces.", "One column for each piece."),
    sheet("After block 1", w.maps.block1, "1 block", "Attention looks back at all earlier pieces, never ahead.", "Each piece knows its neighbours."),
    sheet("After block 14", w.maps.block14, "13 blocks", "The same work, again and again, with other weights.", "The pieces carry more and more meaning."),
    sheet("After block 28", w.maps.block28, "14 blocks", "The last block.", "The last column decides what comes next."),
    { name: "Next piece", shape: `${w.shape.words.toLocaleString("en")} choices`, op: "Linear", art: { kind: "bars", bars: w.choices.slice(0, 4).map(([name, value], i) => ({ name: `“${name}”`, value, text: `${n(value * 100, 1)}%`, hot: i === 0 })) }, does: "Every known piece gets a share, and the highest one is taken. Then everything starts again for the piece after it.", out: `Here it chooses “${w.next}”, the beginning of ${w.facts.usual}. The number comes from the facts.` },
    { name: "Text", shape: "checked", op: "repeat", art: { kind: "result", big: "Checked", small: "every number", good: true }, does: "Code compares every number of the text with the facts. Only then you may see it.", out: `“${w.shown}”` }],
    inside: { title: "Inside one block (a transformer)", times: `${w.shape.blocks} ×`, boxes: [{ text: "RMSNorm", kind: "norm" }, { text: `Attention, ${w.shape.heads} heads, looks only back`, kind: "look" }, { text: "+", kind: "add" }, { text: "RMSNorm", kind: "norm" }, { text: `Linear ${w.shape.width.toLocaleString("en")} → ${w.shape.inside.toLocaleString("en")} → ${w.shape.width.toLocaleString("en")}`, kind: "dense" }, { text: "+", kind: "add" }], jumps: [[0, 2], [3, 5]], text: "We trained small extra layers beside the ready weights, so that it writes short and simple texts." } };
}

/** The plans of our own networks. The test counts the weights from them. */
export const TCN = { width: 24, filter: 3, gaps: [1, 2, 4, 8, 16, 32] };
export const SEANET = { width: 64, narrow: 16, start: 7, filters: [5, 11, 23], gaps: [1, 2, 4, 8] };
export const TWINS = { width: 32, narrow: 8, filters: [5, 11, 23], gaps: [1, 2, 4] };

/** The drawings for a method or a step of the system. `recording` chooses the example of the five checks. */
export function figuresOf(id: string, layers: Layers, recording: Recording = "server"): Figure[] {
  switch (id) {
    case "rule": return [rule(layers)];
    case "points": return points(layers, recording);
    case "beats": return beats(layers);
    case "seanet": return [seanet(layers)];
    case "twins": return [twins(layers)];
    case "general": return [trees(layers)];
    case "forecast": return [forecast(layers)];
    case "text": return [writer(layers)];
    default: return [];
  }
}
/** All drawings for the overview, under their full names. */
export const allFigures = (layers: Layers): Figure[] => [
  ...seanetFirst(layers), ...points(layers, "server").map((f) => ({ ...f, id: `points-${f.id}`, name: { forest: "Isolation Forest", dense: "Dense network", tcn: "TCN" }[f.id]! })),
  ...beats(layers).slice(1).map((f) => ({ ...f, id: `beats-${f.id}`, name: { dense: "Dense autoencoder", cnn: "CNN autoencoder" }[f.id]! })),
  { ...trees(layers), name: "Decision trees" }];
const seanetFirst = (l: Layers) => [seanet(l), { ...twins(l), name: "Storage TCN" }, { ...forecast(l), name: "Forecast transformer" }, { ...writer(l), name: "Language model" }];
