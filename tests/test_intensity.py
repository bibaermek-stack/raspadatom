"""Сызық интенсивтілігінің физикасы: LTE (g·A), A_ki жоқ сызықтарға бағалау, rel режимі, өзіндік жұтылу."""
import numpy as np
import pandas as pd
import pytest

from spectra_ai.elements import KB_EV, T_REF
from spectra_ai.nist import effective_ga, load_database
from spectra_ai.synth import boltzmann_strengths, line_strengths, make_spectrum, self_absorb


@pytest.fixture(scope="module")
def db():
    return load_database()


def near(lines, wl):
    """`wl`-ге ең жақын сызықтың индексі."""
    i = int(np.argmin(np.abs(lines.wl_nm.values - wl)))
    assert abs(lines.wl_nm.values[i] - wl) < 0.1, wl
    return i


def test_effective_ga_uses_aki_and_scales_missing_lines_from_rel():
    lines = pd.DataFrame({"rel": [100.0, 50.0, 10.0, 20.0], "wl_nm": [400.0, 400.0, 400.0, 400.0],
                          "ek_ev": [3.0, 3.0, 3.0, 3.0], "gk": [4.0, 4.0, 4.0, 4.0],
                          "aki": [1e8, 5e7, np.nan, np.nan]})
    ga = effective_ga(lines)
    assert ga[0] == 4e8 and ga[1] == 2e8                      # A_ki белгілі: дәл g·A
    # белгісіз сызықтар белгілілермен бір шкалада: бірдей λ, E_k кезінде g·A ∝ Rel
    assert ga[2] == pytest.approx(ga[0] * 0.1) and ga[3] == pytest.approx(ga[0] * 0.2)


def test_every_line_has_positive_finite_ga(db):
    for name, lines in db.items():
        assert np.isfinite(lines.ga).all() and (lines.ga > 0).all(), name


def test_lte_puts_resonance_lines_on_top_where_rel_does_not(db):
    """Нақты LIBS-тағы K сәтсіздігінің себебі: NIST Rel бойынша 694 нм сызығы резонанс жұбымен шамалас."""
    k = db["K I"]
    r, w = near(k, 766.49), near(k, 693.9)
    lte = line_strengths(k, 9000.0, "lte")
    rel = line_strengths(k, 9000.0)                           # әдепкі режим: rel
    assert set(np.argsort(-lte)[:2]) == {r, near(k, 769.9)}
    assert lte[r] / lte[w] > 50                               # нақты пеллеттерде өлшенгені 50–160
    assert rel[r] / rel[w] < 2
    cu = db["Cu I"]
    assert set(np.argsort(-line_strengths(cu, 9000.0, "lte"))[:2]) == {near(cu, 324.75), near(cu, 327.40)}


def test_lte_temperature_dependence_is_boltzmann(db):
    na = db["Na I"]
    a, b = line_strengths(na, 6000.0, "lte"), line_strengths(na, 12000.0, "lte")
    expect = np.exp(-na.ek_ev.values * (1 / (KB_EV * 12000.0) - 1 / (KB_EV * 6000.0)))
    assert np.allclose(b / a, expect)


def test_rel_mode_is_the_previous_formula(db):
    fe = db["Fe I"]
    assert np.array_equal(line_strengths(fe, 8000.0, "rel"), boltzmann_strengths(fe.rel.values, fe.ek_ev.values, 8000.0))
    assert np.allclose(line_strengths(fe, T_REF, "rel"), fe.rel.values)
    with pytest.raises(ValueError):
        line_strengths(fe, 8000.0, "lte ")


def test_self_absorption_suppresses_thick_resonance_lines_most(db):
    k = db["K I"]
    args = (k.ga.values, k.wl_nm.values, k.ei_ev.values, 9000.0)
    ones = np.ones(len(k))
    thin, thick = self_absorb(ones, *args, 1e-9), self_absorb(ones, *args, 30.0)
    assert np.allclose(thin, 1.0, atol=1e-6)
    assert np.all((thick > 0) & (thick <= 1))
    r, w = near(k, 766.49), near(k, 693.9)
    assert thick[r] < 0.05 and thick[w] > 0.8                 # резонанс басылады, қозған деңгейден шығатыны дерлік жоқ


def test_make_spectrum_modes(db):
    species = sorted(db)
    for kwargs in ({}, {"intensity": "lte"}, {"intensity": "lte", "self_abs": 30.0}):
        spec, y, t = make_spectrum(db, species, np.random.default_rng(3), max_species=8, **kwargs)
        assert spec.shape == (2048,) and np.isfinite(spec).all() and spec.max() == pytest.approx(1.0, abs=1e-6)
        assert 1 <= y.sum() <= 8 and 0 <= t <= 1
    a = make_spectrum(db, species, np.random.default_rng(5), max_species=3)                      # rel
    b = make_spectrum(db, species, np.random.default_rng(5), max_species=3, intensity="lte")
    assert np.array_equal(a[1], b[1]) and a[2] == b[2]        # таңдау мен T бірдей, тек сызық күштері өзгереді
    assert not np.allclose(a[0], b[0])
