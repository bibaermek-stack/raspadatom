"""Классикалық NNLS baseline (spectra_ai/baseline_nnls.py)."""
import numpy as np

from spectra_ai.baseline_nnls import NnlsFitter, auc, split_mask, templates, threshold_for
from spectra_ai.eval_libs_species import ABSENT
from spectra_ai.nist import load_database
from spectra_ai.synth import N_POINTS


def test_fit_recovers_a_known_mixture():
    db = load_database()
    species = ["Na I", "Ca II", "Fe I", "Ne I", "Hg I"]
    A = templates(db, species, 10000.0, 1.6, np.ones(N_POINTS, bool))
    spectrum = A @ np.array([1.0, 0.5, 0.0, 0.0, 0.0]) + 0.02
    for eps in (0.0, 0.01):
        coef, T, fwhm = NnlsFitter(db, species, weight_eps=eps).fit(spectrum)
        assert (T, fwhm) == (10000.0, 1.6)
        np.testing.assert_allclose(coef, [1.0, 0.5, 0.0, 0.0, 0.0], atol=0.03)


def test_split_keeps_identical_compositions_together():
    rng = np.random.default_rng(0)
    oxides = rng.uniform(0, 50, (60, 8)).round()[rng.integers(0, 60, 500)]
    dev, test = split_mask(oxides, "dev"), split_mask(oxides, "test")
    assert np.all(dev ^ test)
    dev_rows = {row.tobytes() for row in oxides[dev]}
    assert not dev_rows & {row.tobytes() for row in oxides[test]}
    assert 0.3 < dev.mean() < 0.5


def test_threshold_respects_the_false_alarm_target():
    species = ["Na I", *ABSENT]
    scores = np.random.default_rng(1).random((200, len(species)))
    for target in (0.01, 0.1, 0.5):
        tau = threshold_for(scores, species, target)
        assert (scores[:, 1:] > tau).any(axis=1).mean() <= target


def test_auc_orders_present_above_absent():
    score = np.array([0.9, 0.8, 0.2, 0.1])
    present = np.array([True, True, False, False])
    assert auc(score, present, ~present) == 1.0
    assert auc(-score, present, ~present) == 0.0
    assert auc(np.zeros(4), present, ~present) == 0.5
