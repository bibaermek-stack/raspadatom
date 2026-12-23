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

from .elements import KB_EV, T_REF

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


def make_spectrum(db: dict, species: list[str], rng: np.random.Generator, max_species=3,
                  intensity="rel", self_abs=0.0):
    """Бір жаттығу үлгісі: (spectrum[2048], multi-hot[n], T_norm).

    self_abs > 0 болса, әр түрдің ең күшті сызығының оптикалық тереңдігі [0.03, self_abs] аралығында
    лог-біркелкі таңдалады (тек lte режимінде).
    """
    k = int(rng.integers(1, max_species + 1))
    chosen = rng.choice(len(species), size=k, replace=False)
    T = rng.uniform(T_MIN, T_MAX)
    fwhm_pts = rng.uniform(0.6, 3.0) / DX
    kernel = pseudo_voigt_kernel(fwhm_pts, eta=rng.uniform(0, 1))
    shift = rng.normal(0, 0.3)

    delta = np.zeros(N_POINTS)
    for s in chosen:
        lines = db[species[s]]
        tau = float(np.exp(rng.uniform(np.log(0.03), np.log(self_abs)))) if self_abs > 0 else 0.0
        st = line_strengths(lines, T, intensity, tau)
        st = st / st.max() * 10 ** rng.uniform(-1.0, 0.0)  # концентрация
        delta += render_lines(lines.wl_nm.values, st, shift)

    sig = np.convolve(delta, kernel, mode="same")
    sig /= sig.max() + 1e-12
    x = np.linspace(-1, 1, N_POINTS)
    base = rng.normal(0, 0.02) + rng.normal(0, 0.02) * x + rng.normal(0, 0.02) * x**2
    shot = rng.normal(0, 1, N_POINTS) * np.sqrt(sig) * rng.uniform(0, 0.02)
    read = rng.normal(0, rng.uniform(0.002, 0.03), N_POINTS)
    spec = np.clip(sig + base + shot + read, 0, None)
    spec /= spec.max() + 1e-8

    y = np.zeros(len(species), dtype=np.float32)
    y[chosen] = 1.0
    return spec.astype(np.float32), y, np.float32((T - T_MIN) / (T_MAX - T_MIN))


class SyntheticSpectra(Dataset):
    """Шексіз дерлік генератор: үлгі idx мен seed бойынша детерминді."""

    def __init__(self, db, n, seed=0, max_species=3, intensity="rel", self_abs=0.0):
        self.db, self.species = db, sorted(db)
        self.n, self.seed, self.max_species = n, seed, max_species
        self.intensity, self.self_abs = intensity, self_abs
        self.epoch = 0

    def set_epoch(self, e):
        self.epoch = e

    def __len__(self):
        return self.n

    def __getitem__(self, i):
        rng = np.random.default_rng([self.seed, self.epoch, i])
        s, y, t = make_spectrum(self.db, self.species, rng, self.max_species, self.intensity, self.self_abs)
        return torch.from_numpy(s)[None], torch.from_numpy(y), torch.tensor(t)
