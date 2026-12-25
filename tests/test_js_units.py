"""Жеке JS бірлік тесттері (камера тесттері — test_camera.py ішінде). Node жоқ болса — өткізіледі."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="node жоқ")
@pytest.mark.parametrize("name", ["calibration_unit", "measurements", "spectrum_confidence", "lab_analysis", "boltzmann", "share", "color", "reference", "quiz", "processing", "peakfit", "absorbance", "explain", "backup", "wavecal", "camera_controls", "response", "tools", "labwork", "nnls", "ops"])
def test_js_unit(name):
    r = subprocess.run(["node", str(ROOT / "web" / "tests" / f"{name}.js")], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
