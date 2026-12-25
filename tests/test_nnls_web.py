"""Веб-лабораториядағы NNLS (web/js/nnls.js) scipy nnls пен spectra_ai/baseline_nnls.py-мен бірдей болуы керек."""
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest
from scipy.optimize import nnls

from spectra_ai.baseline_nnls import VARIANTS, NnlsFitter
from spectra_ai.nist import load_database
from spectra_ai.synth import DX, GRID, lab_species, lte_strengths, render_lines

ROOT = Path(__file__).resolve().parent.parent
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node жоқ")


def node(code, payload):
    r = subprocess.run(["node", "-e", code, "-"], input=json.dumps(payload), capture_output=True, text=True, cwd=ROOT)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_solver_matches_scipy():
    rng = np.random.default_rng(7)
    cases = []
    for m, n in ((60, 8), (400, 30), (2048, 53)):
        a = np.maximum(rng.normal(0.2, 1.0, (m, n)), 0)
        x = np.maximum(rng.normal(0, 1, n), 0)
        cases.append((a, a @ x + rng.normal(0, 0.05, m)))
    code = ("const N = require('./web/js/nnls.js'); const c = JSON.parse(require('fs').readFileSync(0));"
            "console.log(JSON.stringify(c.map(([g, h]) => Array.from(N.fnnls(Float64Array.from(g), Float64Array.from(h), h.length)))))")
    out = node(code, [((a.T @ a).ravel().tolist(), (a.T @ b).tolist()) for a, b in cases])
    for (a, b), x in zip(cases, out):
        np.testing.assert_allclose(x, nnls(a, b)[0], rtol=0, atol=1e-7)


def mixture(db, parts, T, fwhm, seed):
    rng = np.random.default_rng(seed)
    sigma = fwhm / 2.3548 / DX
    half = int(4 * sigma) + 1
    kernel = np.exp(-0.5 * (np.arange(-half, half + 1) / sigma) ** 2)
    y = 0.05 * np.exp(-0.5 * ((GRID - 500) / 80) ** 2)
    for name, amount in parts.items():
        lines = db[name]
        st = lte_strengths(lines.ga.values, lines.wl_nm.values, lines.ek_ev.values, T)
        spec = np.convolve(render_lines(lines.wl_nm.values, st / st.max()), kernel, mode="same")
        y += amount * spec / spec.max()
    y = np.maximum(y + rng.normal(0, 0.003, y.size), 0)
    return y / y.max()


def test_decomposition_matches_the_python_baseline():
    db = load_database()
    species = lab_species(db)
    ions, eps, n_base, base_sigma = VARIANTS["nnls_weighted29"]
    assert not ions
    gaps = np.ones(GRID.size, bool)
    gaps[(GRID > 420) & (GRID < 470)] = False
    gaps[GRID > 800] = False
    spectra = [(mixture(db, {"Na I": 1.0, "Fe I": 0.5, "Ca II": 0.3}, 9000, 1.4, 1), None),
               (mixture(db, {"He I": 1.0, "H I": 0.7}, 12000, 1.0, 2), None),
               (mixture(db, {"Cu I": 0.8, "Mg II": 0.6}, 7000, 2.2, 3), gaps)]
    code = ("const N = require('./web/js/nnls.js'); const D = require('./web/data/lines.js');"
            "const c = JSON.parse(require('fs').readFileSync(0));"
            "console.log(JSON.stringify(c.map(([x, m]) => { const r = N.decompose(x, m, D.species);"
            "return {T: r.T, fwhm: r.fwhm, coef: Object.fromEntries(D.species.map((s, i) => [s.name, r.coef[i]]))}; })))")
    out = node(code, [(x.tolist(), None if m is None else m.astype(int).tolist()) for x, m in spectra])
    for (x, mask), web in zip(spectra, out):
        fitter = NnlsFitter(db, species, mask, eps, n_base, base_sigma)
        coef, T, w = fitter.fit(x)
        assert (web["T"], web["fwhm"]) == (T, w)
        np.testing.assert_allclose([web["coef"][s] for s in species], coef, rtol=0, atol=2e-3)
