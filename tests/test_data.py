"""Check the loaders against facts counted from the original files."""
import pytest

from src.data import DATA, load_ecg, load_machine_temperature

pytestmark = pytest.mark.skipif(not (DATA / "nab").exists(), reason="run python -m src.download_data first")


def test_machine_temperature():
    series, windows = load_machine_temperature()
    assert len(series) == 22695 - 12  # 12 repeated times are removed
    assert series.index.is_unique and series.index.is_monotonic_increasing
    assert len(windows) == 4


def test_ecg_beats():
    signal, fs, beats = load_ecg(119)
    assert fs == 360 and len(signal) == 650000
    assert beats["type"].value_counts().to_dict() == {"N": 1543, "V": 444}
