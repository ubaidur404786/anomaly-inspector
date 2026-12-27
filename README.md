# Anomaly Inspector

**Find it. Highlight it. Explain it.** This project finds strange moments in real time series, marks them on the chart, and gives a reason in plain words.

[Open the live app](https://ubaidur404786.github.io/anomaly-inspector/)

![The start page: a wheel of datasets, the training above, the use below, and the answer on the right](docs/app/start.jpg)

## Which problems it is for

| Type | Example in the app | Similar problems |
|---|---|---|
| **Point anomaly:** a few values are wrong | Taxi demand, a factory machine, a cloud server | Sales, website visits, pumps, payment systems |
| **Subsequence anomaly:** each value is possible, but the pattern is wrong | Heartbeats | Engine cycles, repeated production steps |
| **Only "something was wrong" is known** | Heartbeats of a new person | Bad production batches, customer complaints |
| **Many sensors, one cause:** one broken part changes many signals | A storage system with 171 sensors | Production lines, wind farms, groups of equal machines |

## What you can do in the app

The app opens with one step: pick a dataset. New here? Press **Guide**. It leads from the dataset and the problem to the dashboard, and then to the models. At the end you choose: play with a problem, see the detailed guide, or skip.

![The guide: the rest of the page is dimmed, and an arrow points to the list of anomalies](docs/app/tour.jpg)

### 1. Pick a dataset

Each card shows what we measured, also when the result is weak. Behind the cards are 19 recorded cases.

![Six datasets to choose from: SHAD, MIT-BIH, AIOps KPI, MetroPT-3, NAB and RATs40K](docs/app/welcome.jpg)

### 2. Find a problem

The dashboard has three views. **History** is the saved recording. **Live** plays it like a sensor and is always marked "Replay". **Future** is a saved forecast.

![The dashboard of a cloud server: a list of 11 anomalies, 6 of them false alarms, and the chart](docs/app/dashboard.jpg)

### 3. Investigate

Pick an anomaly and press **Investigate**. You get the label, a possible cause and an explanation. A click opens the next step, the cost with example prices, and the test result.

![The answer for a cloud server: unusually high, the possible cause is a guess, and the explanation names the values](docs/app/answer.jpg)

### 4. See which check caught it

Each net is one check. A strange reading gets stuck, and a line leads to its label. Take a net away and see what is missed.

![The anomaly catcher: five nets with the names of their models, and a label for the caught balls](docs/app/nets.jpg)

### 5. Look inside the model

**Learning** shows the training. **In use** shows how the model finds a problem. Every plus opens the calculation behind a step.

![The network for storage systems at work: readings of three servers, the layers, the scores and the answer](docs/app/how.jpg)

### More pages

<details>
<summary><b>Change the checks</b>: see at once what is caught and what is missed</summary>

![Heartbeats of a difficult person: 31 of 82 strange beats are caught](docs/app/checks.jpg)
</details>

<details>
<summary><b>Storage system</b>: find the broken part among 171 sensors</summary>

![The answer for a storage system with four broken disks](docs/app/storage.jpg)
</details>

<details>
<summary><b>Future</b>: compare a saved forecast with what really came</summary>

![A forecast for New York taxis](docs/app/future.jpg)
</details>

<details>
<summary><b>My own data</b>: check your own CSV file. It never leaves your browser</summary>

In our test on 14 website recordings this method found 80% of the problems, and 43% of its warnings were right. The picture shows an invented example.

![Two warnings in an invented file](docs/app/own-file.jpg)
</details>

<details>
<summary><b>Can I trust it?</b> All test results, also the failures</summary>

![The test results of each field](docs/app/proof.jpg)
</details>

- **All warnings:** 192 saved warnings, each with a report to print.
- **Savings:** put in your own prices and see the formula. The prices at the start are invented.
- **Challenge:** find the anomaly before the inspector does.
- **Try to fool it:** draw on a real signal. The trained models answer in your browser.

## How it works

| Layer | Points | Heartbeats |
|---|---|---|
| 1 | Robust z-score | Height, spread and timing |
| 2 | Same time on earlier days | Closest normal shape |
| 3 | Isolation Forest | PCA and Isolation Forest |
| 4 | Dense network | Dense autoencoder |
| 5 | TCN | 1D-CNN autoencoder |

These five checks learn what is normal. In the app, two of them must agree.

[SEA-Net](https://arxiv.org/abs/2610.17939) is the sixth method, for a person it has never seen. It learns from yes/no labels for 5-second windows and still points to the moment:

![SEA-Net at work: the heart signal, four blocks, the score of every moment, and the answer](docs/app/sea-net.jpg)

The other problems use other models, and the app shows each one at work:

| Problem | Model |
|---|---|
| Storage system | A small network that compares three equal servers |
| Train compressor | One rule: how much it worked in the last hour |
| Short examples (weather, traffic, finance and others) | XGBoost, 200 trees |
| Forecast | Chronos-2-small, a ready model that we did not train |

The app also draws ten models layer by layer, with their real output. This is the forecast model:

![The forecast model as a drawing: readings, patches, its blocks and the forecast](docs/app/transformer.jpg)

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

`npm test` checks that the browser gives the same scores, charts and own-file answers as Python. The app data is already in this repository. You only need the next commands if you want to build the animations of "How it works" again:

```powershell
.venv/Scripts/python -m senior.export_flow
.venv/Scripts/python -m src.export_checks_flow
.venv/Scripts/python -m src.export_seanet_flow
```

The files in `app/public/data/cases/` come from Downtime Inspector (`python src/export_site.py`). The layer outputs in `layers.json` come from `python -m src.export_layers` here, and then from `python src/export_layers.py` there.

New to the topic? Start with [notebooks/00_start_here.ipynb](notebooks/00_start_here.ipynb). Each method has a simple idea, a formula and a small calculation by hand.

## Project structure

```text
app/          website (React, TypeScript, ONNX Runtime Web)
  src/app/       frame, menu and addresses
  src/catalog/   names and texts of fields, checks and methods
  src/data/      loads the saved files and your own CSV
  src/engine/    the checks and networks in the browser
  src/features/  one folder for each part of the website
  src/ui/        small shared parts, such as icons and charts
  src/lib/       time, numbers and formats
  src/styles/    the look of the pages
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
