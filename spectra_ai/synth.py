"""Синтетикалық спектрометр: NIST сызықтары + Больцман интенсивтілігі + pseudo-Voigt профилі + шу.

Әр үлгі — 1–3 түрдің қоспасы (multi-label), плазма температурасы T, құрылғы ені (FWHM),
толқын ұзындығы калибровкасының ығысуы, базалық сызық және шу.

Интенсивтілік режимі (`intensity`):
  rel — I ∝ NIST `Rel` · exp(−E_k/kT) / exp(−E_k/kT_ref): v1–v3 модельдері осымен оқытылған;
  lte — I ∝ g_k·A_ki / λ · exp(−E_k/kT) (LTE, оптикалық жұқа плазма); A_ki жоқ сызықтар nist.effective_ga бағалауымен.
Функциялардағы әдепкі мән `rel`: бұрынғы модельдерді, бағалау скрипттерін және мақаланың (paper/) қайта есептеуін
өзгертпеу үшін. Жаңа модель `lte` режимін анық көрсетіп оқытылады (train.py).
"""
from __future__ import annotations

import numpy as np
import torch
from torch.utils.data import Dataset

from .elements import EXPERIMENTAL_IONS, KB_EV, T_REF

INTENSITY_MODES = ("lte", "rel")
T_MIN, T_MAX = 4_000.0, 15_000.0
LO_NM, HI_NM, N_POINTS = 200.0, 900.0, 2048
GRID = np.linspace(LO_NM, HI_NM, N_POINTS)
DX = GRID[1] - GRID[0]


def boltzmann_strengths(rel, ek_ev, T):
    """I ∝ Rel · exp(−E_k/kT) / exp(−E_k/kT_ref): температураға тәуелділік."""
    return rel * np.exp(-ek_ev * (1.0 / (KB_EV * T) - 1.0 / (KB_EV * T_REF)))


def lte_strengths(ga, wl_nm, ek_ev, T):
    """LTE, оптикалық жұқа плазма: сызықтың энергетикалық интенсивтілігі ∝ g_k A_ki / λ · exp(−E_k/kT).

    Бөлу функциясы U(T) түрдің барлық сызығына ортақ, ал генератор әр түрді өз максимумына нормалайды,
    сондықтан ол қысқарып кетеді.
    """
    return ga / wl_nm * np.exp(-ek_ev / (KB_EV * T))


def self_absorb(strength, ga, wl_nm, ei_ev, T, tau_peak):
    """Өзіндік жұтылу (curve of growth): I' = I·(1 − e^{−τ})/τ.

    τ сызық бойынша ∝ g_k A_ki · λ³ · exp(−E_i/kT) (Доплер профилінің орталығы); ең қалың сызықтікі tau_peak.
    Резонанстық (E_i ≈ 0) күшті сызықтар көбірек басылады — нақты LIBS-та байқалатын әсер.
    """
    depth = ga * wl_nm**3 * np.exp(-ei_ev / (KB_EV * T))
    tau = np.maximum(tau_peak * depth / depth.max(), 1e-12)
    return strength * -np.expm1(-tau) / tau


def pseudo_voigt_kernel(fwhm_pts: float, eta: float) -> np.ndarray:
    half = int(min(max(4 * fwhm_pts, 6), 200))
    x = np.arange(-half, half + 1, dtype=np.float64)
    sigma = fwhm_pts / 2.3548
    gamma = fwhm_pts / 2.0
    gauss = np.exp(-0.5 * (x / sigma) ** 2)
    lorentz = 1.0 / (1.0 + (x / gamma) ** 2)
    k = (1 - eta) * gauss + eta * lorentz
    return k / k.max()


def render_lines(wl_nm, strength, shift_nm=0.0) -> np.ndarray:
    """Сызықтарды торға (сызықтық интерполяциямен) жинайды -> дельта-спектр."""
    pos = (np.asarray(wl_nm) + shift_nm - LO_NM) / DX
    i0 = np.floor(pos).astype(int)
    frac = pos - i0
    out = np.zeros(N_POINTS)
    for idx, w in ((i0, 1 - frac), (i0 + 1, frac)):
        ok = (idx >= 0) & (idx < N_POINTS)
        np.add.at(out, idx[ok], (strength * w)[ok])
    return out


def line_strengths(lines, T, intensity="rel", tau_peak=0.0):
    """Бір түрдің сызық күштері (нормаланбаған). `lines`: load_database() жолдары (`ga` бағаны керек)."""
    if intensity == "rel":
        return boltzmann_strengths(lines.rel.values, lines.ek_ev.values, T)
    if intensity != "lte":
        raise ValueError(f"белгісіз интенсивтілік режимі: {intensity!r} ({', '.join(INTENSITY_MODES)})")
    st = lte_strengths(lines.ga.values, lines.wl_nm.values, lines.ek_ev.values, T)
    if tau_peak > 0:
        st = self_absorb(st, lines.ga.values, lines.wl_nm.values, lines.ei_ev.values, T, tau_peak)
    return st


def random_gaps(rng: np.random.Generator) -> np.ndarray:
    """Нақты спектрометрдің саңылаулары мен диапазон шегі: True — өлшенбеген нүкте.

    1–3 саңылау (ені 10–40 нм); 30 % жағдайда УК жағы (< 200–380 нм), 30 % жағдайда ИҚ жағы (> 700–900 нм) жоқ.
    """
    mask = np.zeros(N_POINTS, bool)
    for _ in range(int(rng.integers(1, 4))):
        width = rng.uniform(10, 40)
        lo = rng.uniform(LO_NM, HI_NM - width)
        mask |= (GRID >= lo) & (GRID <= lo + width)
    if rng.random() < 0.3:
        mask |= GRID < rng.uniform(LO_NM, 380)
    if rng.random() < 0.3:
        mask |= GRID > rng.uniform(700, HI_NM)
    return mask


def random_response(rng: np.random.Generator, sigma: float) -> np.ndarray:
    """Аспаптың тегіс сезімталдық қисығы: ~100 нм сайын N(0, sigma) түйіндер арасында ln-интерполяция."""
    knots = np.linspace(LO_NM, HI_NM, 8)
    return np.exp(np.interp(GRID, knots, rng.normal(0, sigma, len(knots))))


# Саңылаудан тыс қалған ең күшті сызық түрдің ең күшті сызығының осы үлесінен әлсіз болса, түр «көрінбейді»: белгі 0
MIN_VISIBLE = 0.05


def lab_species(db: dict, ions: bool = False) -> list[str]:
    """Лаборатория моделінің түрлері: жарияланған модельдердің 29 түрі; ions=True болса, v5 тәжірибелерінің
    ион түрлері де қосылады."""
    return [s for s in sorted(db) if ions or s not in EXPERIMENTAL_IONS]


def partner(name: str) -> str | None:
    """Сол элементтің басқа иондану күйі: «Ti I» ↔ «Ti II»."""
    symbol, stage = name.rsplit(" ", 1)
    other = {"I": "II", "II": "I"}.get(stage)
    return f"{symbol} {other}" if other else None


def add_partners(species: list[str], chosen, rng: np.random.Generator, prob: float) -> np.ndarray:
    """LIBS плазмасында элементтің бейтарап және ион сызықтары бірге шығады: `prob` ықтималдығымен серігін қосу.

    Екеуінің қатынасы тәуелсіз кездейсоқ концентрация көбейткішінен шығады (Саха теңдеуі есептелмейді).
    """
    out = [int(s) for s in chosen]
    for s in chosen:
        other = partner(species[s])
        if other in species:
            j = species.index(other)
            if j not in out and rng.random() < prob:
                out.append(j)
    return np.array(out)


def make_spectrum(db: dict, species: list[str], rng: np.random.Generator, max_species=3,
                  intensity="rel", self_abs=0.0, gap_prob=0.0, pair_prob=0.0, decades=1.0, noise_floor=0.002,
                  response=0.0):
    """Бір жаттығу үлгісі: (spectrum[2048], multi-hot[n], T_norm).

    self_abs > 0 болса, әр түрдің ең күшті сызығының оптикалық тереңдігі [0.03, self_abs] аралығында
    лог-біркелкі таңдалады (тек lte режимінде).
    gap_prob > 0 болса, сол ықтималдықпен random_gaps() аймақтары нөлденеді; pair_prob — add_partners().
    decades: түрлердің ең күшті сызықтарының қатынасы 10^U(−decades, 0). decades > 1 болса, ең күшті сызығы
    оқу шуының 3σ-нан төмен түр белгіге кірмейді. noise_floor < 0.002 болса, оқу шуы [noise_floor, 0.03]
    аралығында лог-біркелкі (нақты спектрометрде шу синтетикадағыдан әлдеқайда төмен).
    response > 0 болса, спектр random_response(rng, response) қисығына көбейтіледі.
    """
    k = int(rng.integers(1, max_species + 1))
    chosen = rng.choice(len(species), size=k, replace=False)
    if pair_prob > 0:
        chosen = add_partners(species, chosen, rng, pair_prob)
    T = rng.uniform(T_MIN, T_MAX)
    fwhm_pts = rng.uniform(0.6, 3.0) / DX
    kernel = pseudo_voigt_kernel(fwhm_pts, eta=rng.uniform(0, 1))
    shift = rng.normal(0, 0.3)

    delta = np.zeros(N_POINTS)
    strengths = []
    for s in chosen:
        lines = db[species[s]]
        tau = float(np.exp(rng.uniform(np.log(0.03), np.log(self_abs)))) if self_abs > 0 else 0.0
        st = line_strengths(lines, T, intensity, tau)
        st = st / st.max() * 10 ** rng.uniform(-decades, 0.0)  # концентрация
        delta += render_lines(lines.wl_nm.values, st, shift)
        strengths.append(st)

    # gap_prob = 0 болғанда кездейсоқ сандар тізбегі өзгермейді: бұрынғы тест жиындары қайталанады
    mask = random_gaps(rng) if gap_prob > 0 and rng.random() < gap_prob else None
    sig = np.convolve(delta, kernel, mode="same")
    gain = random_response(rng, response) if response > 0 else None
    if gain is not None:
        sig *= gain
    if mask is not None:
        sig[mask] = 0.0
    peak = sig.max() + 1e-12
    sig /= peak
    x = np.linspace(-1, 1, N_POINTS)
    base = rng.normal(0, 0.02) + rng.normal(0, 0.02) * x + rng.normal(0, 0.02) * x**2
    shot = rng.normal(0, 1, N_POINTS) * np.sqrt(sig) * rng.uniform(0, 0.02)
    if noise_floor >= 0.002:
        sigma_read = rng.uniform(noise_floor, 0.03)
    else:
        sigma_read = float(np.exp(rng.uniform(np.log(noise_floor), np.log(0.03))))
    read = rng.normal(0, sigma_read, N_POINTS)
    spec = np.clip(sig + base + shot + read, 0, None)
    if mask is not None:
        spec[mask] = 0.0
    spec /= spec.max() + 1e-8

    y = np.zeros(len(species), dtype=np.float32)
    y[chosen] = 1.0
    if mask is not None or decades > 1:
        noise_limit = 3 * sigma_read * peak if decades > 1 else 0.0
        for s, st in zip(chosen, strengths):
            wl = db[species[s]].wl_nm.values + shift
            idx = np.clip(np.round((wl - LO_NM) / DX).astype(int), 0, N_POINTS - 1)
            amp = st if gain is None else st * gain[idx]
            seen, limit = amp, noise_limit
            if mask is not None:
                seen, limit = amp[~mask[idx]], max(limit, MIN_VISIBLE * amp.max())
            if not len(seen) or seen.max() < limit:
                y[s] = 0.0
    return spec.astype(np.float32), y, np.float32((T - T_MIN) / (T_MAX - T_MIN))


class SyntheticSpectra(Dataset):
    """Шексіз дерлік генератор: үлгі idx мен seed бойынша детерминді."""

    def __init__(self, db, n, seed=0, max_species=3, intensity="rel", self_abs=0.0, gap_prob=0.0, pair_prob=0.0,
                 species=None, decades=1.0, noise_floor=0.002, response=0.0):
        """`species` — модель түрлері (әдепкіде базадағы барлығы): ескі чекпойнт өз тізімімен бағаланады."""
        self.db, self.species = db, lab_species(db) if species is None else list(species)
        self.n, self.seed, self.max_species = n, seed, max_species
        self.intensity, self.self_abs, self.gap_prob, self.pair_prob = intensity, self_abs, gap_prob, pair_prob
        self.decades, self.noise_floor, self.response = decades, noise_floor, response
        self.epoch = 0

    def set_epoch(self, e):
        self.epoch = e

    def __len__(self):
        return self.n

    def __getitem__(self, i):
        rng = np.random.default_rng([self.seed, self.epoch, i])
        s, y, t = make_spectrum(self.db, self.species, rng, self.max_species, self.intensity, self.self_abs,
                                self.gap_prob, self.pair_prob, self.decades, self.noise_floor, self.response)
        return torch.from_numpy(s)[None], torch.from_numpy(y), torch.tensor(t)
