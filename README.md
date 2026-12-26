# Anomaly Inspector

**Find it. Highlight it. Explain it.** This project finds strange moments in real time series, marks them on the chart, and gives a reason in plain words.

[Open the live app](https://ubaidur404786.github.io/anomaly-inspector/)

![The dashboard: a machine breakdown is marked, and data falls through five nets](docs/app/dashboard.jpg)

## Which problems it is for

| Type | Example in the app | Similar problems |
|---|---|---|
| **Point anomaly:** a few values are wrong | Taxi demand, a factory machine, a cloud server | Sales, website visits, pumps, payment systems |
| **Subsequence anomaly:** each value is possible, but the pattern is wrong | Heartbeats | Engine cycles, repeated production steps |
| **Only "something was wrong" is known** | A new patient | Bad production batches, customer complaints |
| **Many sensors, one cause:** one broken part changes many signals | A storage system with 171 sensors | Production lines, wind farms, groups of equal machines |

## What you can do in the app

- **Dashboard:** choose one of six real cases, go through the alerts and read why each one was raised. A short guide explains every part.
- **Five nets:** real problems fall as red balls through one net for each check. Take a net away and see what is missed.
- **Storage system:** pick one of eight recordings, look at the real readings and press "Check for anomalies". You see when it happened, which part broke, what it means, and if the answer was right.
- **For your business:** find a problem like yours, check your own CSV file and estimate the value. The file never leaves your browser.
- **Challenge:** find the anomaly before the inspector does.
- **Try to fool it:** draw on a real signal. The trained models answer in your browser.
- **Can I trust it?** Repair the blamed part and see if the alarm stops. See the mistakes too.

![Choose a problem](docs/app/welcome.jpg)

![The answer for a storage system with four broken disks](docs/app/storage.jpg)

![Checking a file](docs/app/own-file.jpg)

## How it works

| Layer | Points | Heartbeats |
|---|---|---|
| 1 | Robust z-score | Height, spread and timing |
| 2 | Same time on earlier days | Closest normal shape |
| 3 | Isolation Forest | PCA and Isolation Forest |
| 4 | Dense network | Dense autoencoder |
| 5 | TCN | 1D-CNN autoencoder |

[SEA-Net](https://arxiv.org/abs/2610.17939) is the sixth method. It learns from yes/no labels for 5-second windows and still points to the moment.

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

`npm test` checks that the browser gives the same scores as Python.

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
