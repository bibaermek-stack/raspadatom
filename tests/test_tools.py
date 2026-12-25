"""JS құралдарындағы ауа ↔ вакуум түрлендіруі деректерді жасаған Python формуласымен бірдей болуы керек."""
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from spectra_ai.elements import vac_to_air

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="node жоқ")
def test_air_conversion_matches_python():
    wl = np.linspace(200.0, 2000.0, 361)
    code = ("const T = require('./web/js/tools.js'); const w = JSON.parse(process.argv[1]);"
            "console.log(JSON.stringify({air: w.map(T.vacToAir), back: w.map(v => T.airToVac(T.vacToAir(v)))}))")
    r = subprocess.run(["node", "-e", code, json.dumps(wl.tolist())], capture_output=True, text=True, cwd=ROOT)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    np.testing.assert_allclose(out["air"], vac_to_air(wl), rtol=0, atol=1e-10)
    np.testing.assert_allclose(out["back"], wl, rtol=0, atol=1e-9)
