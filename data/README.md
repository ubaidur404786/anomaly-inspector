# Data

All recordings are real. Only "Invented pump" on the page "My own data" is made up.

The full datasets are not in this repository. This gets the first three of the table below:

```
python -m src.download_data
```

The script uses fixed versions and checks each file's SHA-256 checksum.

| Folder | Dataset | Source | Licence |
|---|---|---|---|
| `nab/` | Machine temperature (22,695 readings, every 5 minutes), New York taxi passengers (every 30 minutes) and cloud server delay (every 5 minutes) | [NAB](https://github.com/numenta/NAB) | MIT repository |
| `kpi/` | AIOps 2018 KPI, 29 series, 5.9 million points, 2.26% anomalies | [NetManAIOps](https://github.com/NetManAIOps/KPI-Anomaly-Detection) | MIT repository; it does not say if this covers the data |
| `mitbih/` | MIT-BIH Arrhythmia Database, 48 half-hour ECG records, 360 Hz | [PhysioNet](https://physionet.org/content/mitdb/1.0.0/) | ODC-BY 1.0 |

| `shad/` | SHAD, 215 recordings of a storage system, about 18 hours each | [Inria and Scality](https://github.com/scality/shad), [paper](https://arxiv.org/abs/2610.01168) | AGPL-3.0 |
| not here | MetroPT-3, one compressor of a metro train in Porto, 1.5 million readings of 15 sensors | [UCI](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset) | CC BY 4.0 |
| not here | RATs40K, short signals from many fields | [Hugging Face](https://huggingface.co/datasets/day3/RATs40K-3view) | Apache 2.0, as this public copy says |

[senior/README.md](../senior/README.md) explains how to get SHAD. MetroPT-3 and RATs40K were used in a separate project. This repository only holds the parts that the website shows.

## What the website shows

| Dataset | In the app | Who marked the problems |
|---|---|---|
| SHAD | Eight recordings. We moved the failure times about 11 minutes earlier, because the original labels start too late | The makers caused the failures on purpose |
| MIT-BIH | Five recordings of people | Heart doctors |
| AIOps KPI | Only results and no chart, because the licence of the data is not clear | People |
| MetroPT-3 | Summarised readings and our warnings | The operator reported the air leaks |
| NAB | Three recordings | People |
| RATs40K | Five short examples | An AI, so mistakes are possible |

SHAD is a **benchmark**: data together with fixed tests to compare methods. We use its recordings as a dataset, with our own split. So our numbers are not a place in its ranking.

## Things to know

- **NAB:** 12 timestamps appear twice, because the clock jumps back once.
- **KPI:** 21 series have one point per minute and 8 have one per 5 minutes. Some minutes are missing in most series. Many anomalies last longer than one point.
- **ECG:** each beat has a label. `N` is normal, `V` is a PVC, `A` is an APC.

## Citation

Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. IEEE Eng in Med and Biol 20(3):45-50 (2001).
