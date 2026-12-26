# Data

All data is real. The files are not in this repository. Get them with:

```
python -m src.download_data
```

The script uses fixed versions and checks each file's SHA-256 checksum.

| Folder | Dataset | Source | Licence |
|---|---|---|---|
| `nab/` | Machine temperature (22,695 readings, every 5 minutes), New York taxi passengers (every 30 minutes) and cloud server delay (every 5 minutes) | [NAB](https://github.com/numenta/NAB) | MIT repository |
| `kpi/` | AIOps 2018 KPI, 29 series, 5.9 million points, 2.26% anomalies | [NetManAIOps](https://github.com/NetManAIOps/KPI-Anomaly-Detection) | MIT repository; it does not say if this covers the data |
| `mitbih/` | MIT-BIH Arrhythmia Database, 48 half-hour ECG records, 360 Hz | [PhysioNet](https://physionet.org/content/mitdb/1.0.0/) | ODC-BY 1.0 |

The storage system in the app uses eight recordings of [SHAD](https://github.com/scality/shad) by Inria and Scality, licence AGPL-3.0. They are in `app/public/data/storage/`, with the licence. [senior/README.md](../senior/README.md) explains how to get all 215 recordings.

## Things to know

- **NAB:** 12 timestamps appear twice, because the clock jumps back once.
- **KPI:** 21 series have one point per minute and 8 have one per 5 minutes. Some minutes are missing in most series. Many anomalies last longer than one point.
- **ECG:** each beat has a label. `N` is normal, `V` is a PVC, `A` is an APC.

## Citation

Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. IEEE Eng in Med and Biol 20(3):45-50 (2001).
