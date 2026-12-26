# Senior Inspector

One sensor is easy to watch. A storage system has 171. Senior Inspector finds a failure, names the broken part and explains it in plain words.

## The final result

44 recordings were locked until all rules were written down, and then opened once.

| | Best known method | Ours |
|---|---|---|
| **When?** VUS-PR | 0.71 | **0.96** |
| **Where?** Broken part in first place | 67% | **97%** (33 of 34 events) |
| **What?** F1 for the kind of failure | - | **0.91** |

- No false alarm in 18 normal recordings.
- Two goals were missed: F1 for pattern (0.82) and severity (0.85) stay under 0.90.
- The report overlooks about 1 in 8 failures, mostly slow networks and single stopped programs.
- Our network learned from exact labels of other failures. The known method did not. With normal recordings only, ours reaches 0.83 and 82%.
- A quick look at the data at the start of the project used all recordings. No model learned from the locked part.

**Status:** the models and notebooks are finished. Eight recordings are in the app, under "Storage system". `python -m senior.export_app` makes the files for it.

## Notebooks

| No. | Notebook | Result |
|---|---|---|
| 00 | [171 sensors without fear](notebooks/00_171_sensors.ipynb) | One failure in three steps: detect, root cause, interpretation |
| 01 | [The data and its traps](notebooks/01_data_and_traps.ipynb) | Six traps. All failure labels are about 11 minutes late |
| 02 | [Silence is a signal](notebooks/02_silence.ipynb) | Right part in 98 of 103 failures. With filled gaps: 0 |
| 03 | [Compare the twins](notebooks/03_compare_twins.ipynb) | Simple rules put a broken part first in 126 of 135 events |
| 04 | [The methods of the paper](notebooks/04_paper_methods.ipynb) | With gaps shown instead of filled, known methods name the right part in about 75% of events, not 20%. Our rules: 93% |
| 05 | [From SEA-Net to a grid](notebooks/05_from_seanet_to_grid.ipynb) | One small network scores every minute of every part |
| 06 | [Train the model](notebooks/06_train.ipynb) | Finds the time better than our rules (0.92 against 0.76) and the part equally well (94%), with 3 instead of 16 noisy recordings |
| 07 | [Is the reason true?](notebooks/07_is_the_reason_true.ipynb) | We rename and repair parts to test the answer. When the report says "sure", the part is right in 97 to 99% |
| 08 | [From scores to facts](notebooks/08_from_scores_to_facts.ipynb) | A report names the right kind of failure in 99.6%, and the right pattern and severity in 92%. We also measure what customers feel |
| 09 | [A tiny writer](notebooks/09_tiny_writer.ipynb) | A tiny language model understands 23 of 30 new questions. For the report, fixed sentences stay better |
| 10 | [The final result](notebooks/10_final_result.ipynb) | The numbers hold on the locked recordings. Four of six goals are reached |

Notebooks 00 to 09 use the open recordings. Only notebook 10 uses the locked part.

## Rebuild all numbers

```
git clone https://github.com/scality/shad data/shad
python -m senior.train
```

It runs every missing step, then all notebooks, and compares the new tables with the old ones. From zero, it takes most of a day on a small laptop. `python -m senior.train --tables` runs only the notebooks, from saved runs.

## Data

[SHAD](https://github.com/scality/shad) by Inria and Scality: 215 recordings of a real storage system, 18 hours each, with failures caused on purpose. The data is not in this repository. We use commit `0f1a715`.

Licence of the data: AGPL-3.0.

> Stanzione, Barbe, Parrino, Fourmann, Boniol. *Detect, Explain, Interpret: An End-to-End Benchmark for Time Series Anomaly Detection, Explainability and Interpretability.* NeurIPS 2026, Evaluations and Datasets Track. [arXiv:2610.01168](https://arxiv.org/abs/2610.01168)
