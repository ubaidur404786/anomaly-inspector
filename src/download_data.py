"""Download the datasets from their official pages.

Run from the project folder:  python -m src.download_data
Files that are already present and correct are skipped.
"""
import hashlib
import json
import shutil
import urllib.request
import zipfile
from pathlib import Path

from tqdm import tqdm

DATA = Path(__file__).resolve().parent.parent / "data"
CHECKSUMS = Path(__file__).with_name("data_checksums.json")

# Fixed commits, so everyone gets exactly the same files.
NAB = "https://raw.githubusercontent.com/numenta/NAB/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/"
KPI = "https://raw.githubusercontent.com/NetManAIOps/KPI-Anomaly-Detection/d06bda15d511d930cbf4e6a6de14bd94d790f0f2/"

FILES = {  # where we save it: where it comes from
    "nab/machine_temperature_system_failure.csv": NAB + "data/realKnownCause/machine_temperature_system_failure.csv",
    "nab/nyc_taxi.csv": NAB + "data/realKnownCause/nyc_taxi.csv",
    "nab/ec2_request_latency_system_failure.csv": NAB + "data/realKnownCause/ec2_request_latency_system_failure.csv",
    "nab/combined_windows.json": NAB + "labels/combined_windows.json",
    "nab/combined_labels.json": NAB + "labels/combined_labels.json",
    "nab/README.md": NAB + "data/README.md",
    "nab/LICENSE.txt": NAB + "LICENSE.txt",
    "kpi/phase2_train.csv.zip": KPI + "Finals_dataset/phase2_train.csv.zip",
    "kpi/phase2_ground_truth.hdf.zip": KPI + "Finals_dataset/phase2_ground_truth.hdf.zip",
    "kpi/LICENSE": KPI + "LICENSE",
    "mitbih/mit-bih-arrhythmia-database-1.0.0.zip": "https://physionet.org/content/mitdb/get-zip/1.0.0/",
}


def sha256(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def download(url: str, target: Path) -> None:
    """Save url to target. A half-finished file never gets the final name."""
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_name(target.name + ".part")
    with urllib.request.urlopen(url, timeout=60) as r, part.open("wb") as f:
        total = int(r.headers.get("Content-Length") or 0) or None
        with tqdm(total=total, unit="B", unit_scale=True, desc=target.name) as bar:
            while chunk := r.read(1 << 16):
                f.write(chunk)
                bar.update(len(chunk))
    part.replace(target)


def extract(path: Path) -> None:
    """Unpack a zip into the folder it is in."""
    with zipfile.ZipFile(path) as z:
        for item in z.infolist():
            name = Path(item.filename)
            if item.is_dir() or "__MACOSX" in name.parts or name.name == ".DS_Store":
                continue
            out = (path.parent / name).resolve()
            if not out.is_relative_to(path.parent.resolve()):
                raise ValueError(f"Unsafe path in {path.name}: {item.filename}")
            if out.exists() and out.stat().st_size == item.file_size:
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            with z.open(item) as src, out.open("wb") as dst:
                shutil.copyfileobj(src, dst)


def main() -> None:
    known = json.loads(CHECKSUMS.read_text()) if CHECKSUMS.exists() else {}
    for name, url in FILES.items():
        target = DATA / name
        if not (target.exists() and sha256(target) == known.get(name)):
            download(url, target)
            found = sha256(target)
            if known.setdefault(name, found) != found:
                raise ValueError(f"{name} is not the file we tested (checksum differs)")
        if target.suffix == ".zip":
            extract(target)
        print("ok ", name)
    CHECKSUMS.write_text(json.dumps(known, indent=2) + "\n")
    print("DATA READY")


if __name__ == "__main__":
    main()
