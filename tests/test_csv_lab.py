"""Веб CSV талдауының алдын ала өңдеуі (web/js/lab-analysis.js) SuperLIBS-та тексерілген Python жолымен бірдей."""
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from spectra_ai.eval_libs_species import rebin_to_grid

ROOT = Path(__file__).resolve().parent.parent
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node жоқ")


@pytest.mark.parametrize("step", [0.05, 0.3, 1.0, 3.0])
def test_js_grid_matches_python_rebinning(tmp_path, step):
    rng = np.random.default_rng(int(step * 100))
    wl = np.sort(rng.uniform(190.0, 910.0, int(720 / step)))     # біркелкі емес қадам
    wl = wl[~((wl > 351) & (wl < 372))]                          # спектрометр саңылауы
    signal = rng.random(len(wl)) ** 4 - 0.02                     # аздаған теріс мәндер
    data = tmp_path / "spectrum.json"
    data.write_text(json.dumps({"wavelengths": wl.tolist(), "intensity": signal.tolist()}))
    code = (f"const L = require({json.dumps(str(ROOT / 'web' / 'js' / 'lab-analysis.js'))});"
            f"const d = require({json.dumps(str(data))});"
            "process.stdout.write(JSON.stringify(Array.from(L.toLabGrid(d.wavelengths, d.intensity).x)));")
    out = subprocess.run(["node", "-e", code], capture_output=True, text=True, check=True).stdout
    np.testing.assert_allclose(np.array(json.loads(out)), rebin_to_grid(wl, signal[None])[0], atol=2e-6)
