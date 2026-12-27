# Anomaly Inspector

**Find it. Highlight it. Explain it.** This project finds strange moments in real time series, marks them on the chart, and gives a reason in plain words.

[Open the live app](https://ubaidur404786.github.io/anomaly-inspector/)

![The dashboard: three months of a train compressor, with the warnings in yellow and the leak the operator reported below](docs/app/dashboard.jpg)

## Which problems it is for

| Type | Example in the app | Similar problems |
|---|---|---|
| **Point anomaly:** a few values are wrong | Taxi demand, a factory machine, a cloud server | Sales, website visits, pumps, payment systems |
| **Subsequence anomaly:** each value is possible, but the pattern is wrong | Heartbeats | Engine cycles, repeated production steps |
| **Only "something was wrong" is known** | A new patient | Bad production batches, customer complaints |
| **Many sensors, one cause:** one broken part changes many signals | A storage system with 171 sensors | Production lines, wind farms, groups of equal machines |

## What you can do in the app

- **Dashboard:** choose a field and one of 19 recorded cases: factory machines, servers, storage, heartbeats, city demand and short examples. One page has **Past** (search the recording), **Current** (a recording that plays like a sensor, always marked "Replay"), **Future** (a saved forecast beside a simple one) and, for most cases, **Checks** (change the checks and see the answer at once).
- **All warnings:** 192 saved warnings with what, where, why, and the next step. Where we have the information, also a possible cause (a guess) and an estimated cost with example prices. Each has a report to print.
- **Five nets:** real problems fall as red balls through one net for each check. Take a net away and see what is missed.
- **Storage system:** pick one of eight recordings, look at the real readings and press "Check for anomalies". You see when it happened, which part broke, what it means, and if the answer was right.
- **My own data:** check your own CSV file. It never leaves your browser. In our test on 14 website recordings this method found 80% of the problems, and 43% of its warnings were right.
- **Savings:** put in your own prices and see the formula. The prices at the start are invented examples.
- **Challenge:** find the anomaly before the inspector does.
- **Try to fool it:** draw on a real signal. The trained models answer in your browser.
- **How it works:** a diagram from the sensor to the answer, and one page for each field with data, method, formulas, results and where it fails.
- **Can I trust it?** All test results with their false alarms. Repair the blamed part and see if the alarm stops. See the mistakes too.

**Choose a field.** Every problem uses real data.

![Six fields to choose from](docs/app/welcome.jpg)

**Read the answer:** what, what to do, the cost with example prices, where and why.

![The answer for a machine whose temperature fell](docs/app/answer.jpg)

**Change the checks** and see at once what is caught and what is missed.

![A machine breakdown is marked, and data falls through five nets](docs/app/checks.jpg)

**Look ahead** with a saved forecast, and compare it with what really came.

![A forecast for New York taxis that missed the peak of New Year's Eve](docs/app/future.jpg)

**Find the broken part** in a storage system.

![The answer for a storage system with four broken disks](docs/app/storage.jpg)

**Check your own file.** This one is an invented example.

![Two warnings in an invented file](docs/app/own-file.jpg)

**See where it works and where it fails.**

![The test results of each field](docs/app/proof.jpg)

## How it works

| Layer | Points | Heartbeats |
|---|---|---|
| 1 | Robust z-score | Height, spread and timing |
| 2 | Same time on earlier days | Closest normal shape |
| 3 | Isolation Forest | PCA and Isolation Forest |
| 4 | Dense network | Dense autoencoder |
| 5 | TCN | 1D-CNN autoencoder |

[SEA-Net](https://arxiv.org/abs/2610.17939) is the sixth method. It learns from yes/no labels for 5-second windows and still points to the moment.

The website has no server. The warnings, forecasts and AI texts were made before on our computer and are saved files. The five checks, the storage network, "Try to fool it" and your own file are calculated in your browser. Connecting a live sensor needs the full local system (Downtime Inspector), which is a separate project.

## Results on test data

Average F1 of three training runs. F1 is 1 when every anomaly is found without a false alarm.

**Points** (AIOps 2018 KPI data, three series, counted as events)

| Method | Easy | Daily pattern | Noisy |
|---|---|---|---|
| L1 Robust z-score | 0.76 | 0.78 | 0.83 |
| L2 Same time on earlier days | 0.76 | 0.74 | 0.86 |
| L3 Isolation Forest | 0.76 | 0.76 | **0.89** |
| L4 Dense network | 0.76 | **0.80** | 0.87 |
| L5 TCN | 0.76 | **0.80** | 0.88 |
| All five, one after the other | 0.75 | **0.80** | 0.84 |

**Heartbeats** (MIT-BIH, three people, counted as beats)

| Method | Easy | Medium | Hard |
|---|---|---|---|
| L1 Three simple facts | 1.00 | 1.00 | **0.88** |
| L2 Closest normal shape | 1.00 | 1.00 | 0.47 |
| L3 PCA and Isolation Forest | 0.90 | 0.99 | 0.29 |
| L4 Dense autoencoder | 1.00 | 1.00 | 0.51 |
| L5 1D-CNN autoencoder | 1.00 | 1.00 | 0.47 |
| All five, one after the other | 0.73 | 1.00 | **0.88** |

**SEA-Net, 21 people it has never seen:** F1 0.65 to 0.84 over three runs. In 85 to 87% of all abnormal windows, its highest moment was on an abnormal beat. By luck this would be 33%.

**Storage system** (SHAD, 44 recordings used once, at the end)

| Question | Our network | Best method we tested from the SHAD paper |
|---|---|---|
| When? VUS-PR, 1 is best | **0.96** | 0.71 |
| Where? A broken part comes first | **97%** | 67% |

The race is not equal: our network learned from known failures, the other method did not. A full report overlooks about 1 in 8 failures. Details are in [senior/README.md](senior/README.md).

**Train compressor** (MetroPT-3, three later air leaks, opened once, at the end)

| Method | Leaks noticed | Before the reported start | False alarms per month |
|---|---|---|---|
| Working time in the last hour, one limit (used) | 3 of 3 | 1 of 3, by 1.5 hours | 1.3 |
| Simple statistics, all sensors | 3 of 3 | 1 of 3, by 4.7 hours | 0.6 |
| Fixed limit for each sensor | 3 of 3 | 1 of 3, by 10.7 hours | 1.3 |

The rule was fixed before the test, so we did not switch afterwards. The other two leaks were noticed 1.3 and 1.5 hours after their reported start. It is one machine with few leaks.

### What we learned

- **Simple methods are hard to beat.** For the hard heartbeats, the time since the last beat matters more than a neural network.
- **More layers are not always better.** False alarms add up. For the easy person, the five layers together raise about 157 false alarms.
- **SEA-Net depends on the training run and on the person.** For some people it fails, and the app shows one of them.
- The app uses a different rule from the tables above: an alert needs two checks that agree. You can change this number.

## Run it

You need Python 3.12, [uv](https://docs.astral.sh/uv/) and Node 24. The setup script is for Windows.

```powershell
./setup_env.ps1
.venv/Scripts/python -m src.download_data
.venv/Scripts/python -m src.train_point
.venv/Scripts/python -m src.train_subsequence
.venv/Scripts/python -m src.export_app
.venv/Scripts/python -m pytest
```

The two training commands write the tables to `results/` and the figures to `docs/figures/`. To start the app:

```powershell
cd app
npm install
npm run dev
```

`npm test` checks that the browser gives the same scores, charts and own-file answers as Python. The files in `app/public/data/cases/` come from Downtime Inspector (`python src/export_site.py`).

New to the topic? Start with [notebooks/00_start_here.ipynb](notebooks/00_start_here.ipynb). Each method has a simple idea, a formula and a small calculation by hand.

## Project structure

```text
app/          website (React, TypeScript, ONNX Runtime Web)
senior/       the storage system: data, network, tests, lessons
src/          data, models, training, explanations, trust checks
notebooks/    step-by-step lessons
results/      test results
docs/         figures and screenshots
tests/        Python tests
```

## Limits

- This is a study project, not a medical tool.
- A reason explains why the model raised the alert. It does not prove the real cause.
- We looked at the test data while building the app. So the numbers of the app cases are examples, not a new independent test.

Data sources and licences are in [data/README.md](data/README.md).
