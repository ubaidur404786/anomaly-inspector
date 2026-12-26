# Eight recordings from SHAD

Source: [SHAD](https://github.com/scality/shad) by Inria and Scality, commit `0f1a715`. Licence: AGPL-3.0, see `LICENSE.txt`.

What we changed: the readings are the same, but stored as 32-bit numbers in one file for each recording. The failure times are moved about 11 minutes earlier, because the original labels start too late (see `senior/notebooks/01_data_and_traps.ipynb`). Made by `senior/export_app.py`.
