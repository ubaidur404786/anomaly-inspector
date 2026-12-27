import { loadJson, type Check } from "../../data/packs";
import { CHECK_WORDS } from "../../catalog/checks";
import { useLoad, Waiting } from "../../ui/Bits";

type Row = Record<string, any>;
export interface Results { point: Row[]; heart: Row[]; seanet: Row[]; people: Row[]; trust: Row[] }

const LESSONS: { check: Check; idea: string; formula: string; worked: string; weak: string }[] = [
  { check: "L1", idea: "Learn the usual middle and the usual spread. Then ask how far away the new value is.", formula: "z = | value − middle | ÷ spread", worked: "Usual temperature 90, usual spread 5. Today it is 60. | 60 − 90 | ÷ 5 = 6. That is six spreads away, so it is strange.", weak: "It does not know the time. A cold value at night and at noon look the same." },
  { check: "L2", idea: "Compare with the same time on earlier days, or with the closest normal beat we know.", formula: "z = | value − same time on earlier days | ÷ spread", worked: "Thursdays at 8:00 about 20,000 people take a taxi. Today it is 9,000 and the usual spread is 1,000. The score is 11.", weak: "When every day is different, there is nothing to compare with." },
  { check: "L3", idea: "Ask random yes/no questions about simple facts. Odd things stand alone after a few questions.", formula: "score = 2 ^ ( − questions needed ÷ questions expected )", worked: "Normal moments need about 10 questions. This one needs 4. 2 ^ ( −4 ÷ 10 ) = 0.76. Values close to 1 are odd.", weak: "It says that something is odd. We tested its reasons, and they are not reliable." },
  { check: "L4", idea: "Train a small network on normal data only. It predicts the next value, or redraws a beat. Large mistakes mean that something is new.", formula: "error = | value − prediction |", worked: "The network expects 85 and the sensor says 60. The error is 25. Normally it is about 1.", weak: "It gets used to slow changes." },
  { check: "L5", idea: "The same idea with a network that looks for small patterns on several time scales (TCN for values, 1D-CNN for beats).", formula: "error = | value − prediction |", worked: "The network expects 21,000 riders after the last hours. Only 9,000 come. The error is 12,000.", weak: "It is not always better. On these data it is about as good as the simple network." },
];

const PERSON: Record<string, string> = { easy: "Person 1: easy", medium: "Person 2: medium", hard: "Person 3: hard" };
const METHOD: Record<string, string> = {
  "L1 Robust z-score": "Usual range (robust z-score)", "L2 Same time on earlier days": "Look back (same time on earlier days)", "L3 Isolation Forest": "Odd one out (Isolation Forest)",
  "L4 Dense network": "Simple network (dense)", "L5 TCN": "Pattern network (TCN)", Cascade: "All five together", "Layer 1 without timing": "Usual range, without timing",
  "L1 Three simple facts": "Usual range (three facts)", "L2 Closest normal shape": "Look back (closest normal shape)", "L3 PCA + Isolation Forest": "Odd one out (PCA, Isolation Forest)",
  "L4 Dense autoencoder": "Simple network (dense autoencoder)", "L5 1D-CNN autoencoder": "Pattern network (1D-CNN autoencoder)", "Same network, all moments": "Same network, all moments decide",
};
const pct = (v: number) => `${Math.round(v * 100)}%`;
const SERIES: Record<string, string> = { easy: "Website, easy", daily: "Website, daily rhythm", noisy: "Website, noisy" };

export function How() {
  const { data, error } = useLoad(() => loadJson<Results>("results"), "results");
  return (
    <div className="page how">
      <h1>How it works</h1>
      <p className="lead">First we show the inspector normal data. It learns what is usual. Then five different checks look at new data, from very simple to a neural network. When enough of them agree, you get an alert.</p>
      <section>
        <h2>The five checks</h2>
        <ol className="lessons">{LESSONS.map((l) => (
          <li key={l.check}><h3>{CHECK_WORDS[l.check].name}</h3><p>{l.idea}</p><details className="maths"><summary>Show the maths</summary><div><p className="formula">{l.formula}</p><p>An example with simple numbers: {l.worked}</p></div></details><p className="weak"><strong>Weak point:</strong> {l.weak}</p></li>))}</ol>
      </section>
      <section>
        <h2>SEA-Net: when you only know “something was wrong”</h2>
        <p>Exact labels are expensive. It is much easier to say “there was a problem in these five seconds”. SEA-Net learns from such simple labels. It gives each of the 900 moments a score, and only the highest 10% decide. So the answer comes with a place, although nobody ever showed it a place.</p>
        <details className="maths"><summary>Show the maths</summary><div><p className="formula">window score = average of the highest 10% of the moment scores</p><p>Ten moments with the scores 0, 0, 1, 0, 9, 0, 0, 2, 0, 0. The highest 10% is one moment: 9. The average of all is only 1.2, so a short problem would disappear.</p></div></details>
        <p>The method is from the paper <a href="https://arxiv.org/abs/2610.17939">SEA-Net</a>. We use it here for a new task: finding abnormal heartbeats in people it has never seen.</p>
      </section>
      <section>
        <h2>Many sensors: which part is the cause?</h2>
        <p>The storage system has three servers that do the same work. So the best question is not “is this value high?” but “is this server different from the other two?”. A small network (TCN) reads every part in three ways: against the other servers, against its own past, and by its missing readings. It gives each of the 15 parts a score for every minute.</p>
        <details className="maths"><summary>Show the maths</summary><div><p className="formula">difference = log(value of this server) − average of log(value of the other two)</p><p>Two servers write 100 MB and one writes 50 MB. The difference is log(50) − log(100) = −0.69. On a busy day all three write twice as much, and the difference stays the same.</p></div></details>
        <p>It learned from 171 recordings in which we know every failure. It was tested once on 44 others. There it put a broken part first in 33 of 34 failures. The best method we tested from the SHAD paper did this in 67%. But it learned without knowing the failures, so the race is not equal. When the whole report is counted, about 1 in 8 failures is overlooked, mostly slightly slow networks and single stopped programs. There was no false alarm in 18 normal recordings.</p>
      </section>
      <section>
        <h2>Results on data the inspector never learned from</h2>
        {!data ? <Waiting error={error} /> : <>
          <h3>Strange moments, in website data of a large internet company</h3>
          <p>Average of three training runs. “Found” is the share of real problems. “Correct” is the share of alerts that were right. In “All five together”, the checks work one after the other, and each one looks only at what the earlier ones left. Their false alarms add up. That is why the other pages ask two checks to agree instead.</p>
          <Table head={["Data", "Method", "Found", "Correct", "False alarms per day"]} rows={data.point.map((r) => [SERIES[r.series] ?? r.series, METHOD[r.method] ?? r.method, pct(r.recall), pct(r.precision), r["false per day"].toFixed(2)])} />
          <h3>Strange heartbeats, one person at a time</h3>
          <Table head={["Record", "Method", "Found", "Correct"]} rows={data.heart.filter((r) => r.recall !== undefined).map((r) => [PERSON[r.record] ?? r.record, METHOD[r.method] ?? r.method, pct(r.recall), pct(r.precision)])} />
          <h3>New people</h3>
          <p>21 people that were not in the training. “Right place” is how often the marked moments belong to an abnormal beat. In the second part, the five checks first learned the normal beats of the same person. SEA-Net knew nothing about them.</p>
          <Table head={["Part", "Method", "Found", "Correct", "Right place", "Place by luck"]} rows={data.seanet.map((r) => [r.windows === "complete records" ? "Complete recordings" : "Last 40% of each recording", METHOD[r.method] ?? r.method, pct(r.recall), pct(r.precision), pct(r["points right"]), pct(r["by luck"])])} />
          <p>For person 1, normal beats changed slowly during the recording. That is why all five together raise many false alarms there.</p>
          <p>One honest note: the largest network is not the winner everywhere. On these data the simple checks are often as good, and they are much easier to explain.</p>
        </>}
      </section>
      <section>
        <h2>Data and licences</h2>
        <ul>
          <li><a href="https://physionet.org/content/mitdb/1.0.0/">MIT-BIH Arrhythmia Database</a> (ODC-BY 1.0). Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. IEEE Eng in Med and Biol, 2001. Goldberger et al. PhysioNet, 2000.</li>
          <li><a href="https://github.com/numenta/NAB">Numenta Anomaly Benchmark</a> (MIT licence): machine temperature, New York taxis and an Amazon cloud server.</li>
          <li><a href="https://github.com/scality/shad">SHAD</a> by Inria and Scality (<a href="data/storage/LICENSE.txt">AGPL-3.0</a>): eight recordings of a storage system. Stanzione et al. <a href="https://arxiv.org/abs/2610.01168">Detect, Explain, Interpret</a>, 2026. We moved the failure times about 11 minutes earlier, because the original labels start too late.</li>
          <li><a href="https://archive.ics.uci.edu/dataset/791/metropt+3+dataset">MetroPT-3</a> (CC BY 4.0): the air compressor of a train in Porto. We show summarised readings and our own warnings.</li>
          <li>RATs40K (Apache 2.0, as the public copy says): five short examples from other fields. Its labels were written by an AI, so they are not always right.</li>
          <li>AIOps KPI competition data: only our results are shown here, not the data itself.</li>
        </ul>
      </section>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return <div className="scroll"><table className="big"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className={i && r[0] !== rows[i - 1][0] ? "new" : ""}>{r.map((c, k) => <td key={k}>{k === 0 && i && rows[i - 1][0] === c ? "" : c}</td>)}</tr>)}</tbody></table></div>;
}
