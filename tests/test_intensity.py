"""Сызық интенсивтілігінің физикасы: LTE (g·A), A_ki жоқ сызықтарға бағалау, rel режимі, өзіндік жұтылу."""
import numpy as np
import pandas as pd
import pytest

from spectra_ai.elements import KB_EV, T_REF
from spectra_ai.nist import effective_ga, load_database
from spectra_ai.synth import (N_POINTS, T_MAX, T_MIN, add_partners, boltzmann_strengths, element_stages, line_strengths,
                              make_spectrum, partner, random_gaps, saha_ratio, self_absorb)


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


def test_estimated_ga_never_exceeds_the_largest_measured_value(db):
    """Sr II 850.6 нм: Rel-ден бағалау g·A = 2.9·10¹¹ берер еді (резонанс сызығы 5.6·10⁸)."""
    for name, lines in db.items():
        known = lines.aki.to_numpy() > 0
        if known.any():
            assert lines.ga.to_numpy()[~known].max(initial=0) <= lines.ga[known].max() * (1 + 1e-9), name
    sr = db["Sr II"]
    top = np.argsort(-line_strengths(sr, 9000.0, "lte"))[:2]
    assert set(top) == {near(sr, 407.77), near(sr, 421.55)}


def test_ion_species_are_neutral_partners(db):
    species = sorted(db)
    assert partner("Ti I") == "Ti II" and partner("Ti II") == "Ti I"
    chosen = add_partners(species, [species.index("Ti II"), species.index("Na I")], np.random.default_rng(0), 1.0)
    assert [species[i] for i in chosen] == ["Ti II", "Na I", "Ti I"]  # Na II базада жоқ
    s, y, _ = make_spectrum(db, species, np.random.default_rng(3), max_species=1, intensity="lte", pair_prob=1.0)
    names = {species[i] for i in np.flatnonzero(y)}
    assert len(names) == (2 if any(partner(n) in db for n in names) else 1)


def test_gaps_zero_the_spectrum_and_hide_unseen_species(db):
    species = sorted(db)
    mask = random_gaps(np.random.default_rng(1))
    assert mask.shape == (N_POINTS,) and 0 < mask.sum() < N_POINTS
    for seed in range(20):
        s, y, _ = make_spectrum(db, species, np.random.default_rng(seed), max_species=3, intensity="lte", gap_prob=1.0)
        assert s.max() == pytest.approx(1.0, abs=1e-5) and (s == 0).any()
    # саңылаусыз режим кездейсоқ сандар тізбегін өзгертпейді: бұрынғы тест жиындары қайталанады
    a = make_spectrum(db, species, np.random.default_rng(7), intensity="lte")
    b = make_spectrum(db, species, np.random.default_rng(7), intensity="lte", gap_prob=0.0, pair_prob=0.0)
    assert np.array_equal(a[0], b[0]) and np.array_equal(a[1], b[1])


def test_wide_dynamic_range_labels_only_species_above_the_noise(db):
    species = sorted(db)
    hidden = 0
    for seed in range(40):
        _, y_wide, _ = make_spectrum(db, species, np.random.default_rng(seed), max_species=8, intensity="lte",
                                     decades=3.0, noise_floor=0.01)
        k = int(np.random.default_rng(seed).integers(1, 9))
        assert 1 <= y_wide.sum() <= k
        hidden += k - int(y_wide.sum())
    assert hidden > 0                                         # 10^-3 қатынаста кей түр шудан төмен қалады
    # әдепкі параметрлер бұрынғы генераторды дәл қайталайды
    a = make_spectrum(db, species, np.random.default_rng(7), max_species=8, intensity="lte")
    b = make_spectrum(db, species, np.random.default_rng(7), max_species=8, intensity="lte", decades=1.0,
                      noise_floor=0.002)
    assert np.array_equal(a[0], b[0]) and np.array_equal(a[1], b[1])


def test_saha_ratio_grows_with_temperature_and_falls_with_electron_density():
    # Ca, 10 000 K, n_e = 1e17: ион бейтараптан ондаған есе көп (LIBS-та Ca негізінен иондалған)
    assert 30 < saha_ratio(6.1132, 10_000, 1e17) < 50
    assert saha_ratio(6.1132, 12_000, 1e17) > saha_ratio(6.1132, 10_000, 1e17)
    assert np.isclose(saha_ratio(6.1132, 10_000, 1e18), saha_ratio(6.1132, 10_000, 1e17) / 10)


def test_saha_mode_couples_the_stages_of_an_element(db):
    species = ["Ca I", "Ca II", "Fe I", "Fe II", "Na I"]
    assert element_stages(species) == [[0, 1], [2, 3], [4]]
    hot_ca = []
    for i in range(300):
        _, y, t = make_spectrum(db, species, np.random.default_rng([5, i]), max_species=1, intensity="lte",
                                saha=True)
        assert not (y[[0, 1]].any() and y[[2, 3]].any()) and not (y[4] and y[:4].any())  # бір ғана элемент
        if (y[0] or y[1]) and t * (T_MAX - T_MIN) + T_MIN > 11_000:
            hot_ca.append(y[1])
    assert hot_ca and np.mean(hot_ca) == 1.0  # ыстық плазмада Ca II әрқашан көрінеді
    with pytest.raises(ValueError):
        make_spectrum(db, species, np.random.default_rng(0), saha=True)  # rel режимі

