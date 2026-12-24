import numpy as np

from spectra_ai.eval_calibration import fit_platt, fit_temperature, libs_pairs, nll


def _sample(temperature, shift=0.0, n=200_000):
    rng = np.random.default_rng(1)
    z = rng.normal(0.0, 4.0, n)
    y = (rng.random(n) < 1.0 / (1.0 + np.exp(-(z / temperature + shift)))).astype(float)
    return z, y


def test_temperature_and_platt_recover_known_distortion():
    z, y = _sample(2.0)
    assert abs(fit_temperature(z, y) - 2.0) < 0.05
    assert nll(z / 2.0, y) < nll(z, y)
    z, y = _sample(0.5, shift=1.0)
    a, b = fit_platt(z, y)
    assert abs(a - 2.0) < 0.05 and abs(b - 1.0) < 0.05


def test_libs_pairs_use_only_reliable_labels():
    species = ["Si I", "Si II", "Hg I"]
    logits = np.array([[1.0, 3.0, -2.0], [-1.0, -4.0, 2.0]])
    oxides = np.zeros((2, 8))
    oxides[0, 0] = 50.0  # тек бірінші пеллетте SiO2 ≥ 1 wt %
    oxides[1, 0] = 0.5  # аз мөлшер: белгісіз, алынбайды
    z, y, names = libs_pairs(logits, species, oxides)
    assert names.tolist() == ["Si", "Hg I", "Hg I"]
    assert z.tolist() == [3.0, -2.0, 2.0]
    assert y.tolist() == [1.0, 0.0, 0.0]
