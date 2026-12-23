"""Классикалық салыстыру (baseline): LTE шаблондарын теріс емес ең кіші квадраттармен (NNLS) сәйкестендіру.

  python -m spectra_ai.baseline_nnls --data data/zenodo.10K_EARTH.2.4mJ.csv [--checkpoint checkpoints/spectral_net.pt]
  python -m spectra_ai.baseline_nnls --synthetic [--n 1000]

Спектр y ≈ Σ_s c_s·t_s(T, w) + фон, c_s ≥ 0. t_s — түрдің генератордағыдай LTE спектрі (ең биік сызығы 1),
фон — кең Гаусс функцияларының теріс емес қосындысы. T мен сызық ені w тордан ең аз қалдық бойынша алынады,
түрдің бағасы — c_s. Нұсқалар:
  nnls            — кәдімгі NNLS, жарияланған модельдің 29 түрі, сирек фон;
  nnls_weighted   — қалдық 1/√(y + 0.01) салмағымен (әлсіз сызықтар да ескеріледі), 8 ион түрі қосылған, тығыз фон;
  nnls_weighted29 — сол салмақ пен фон, бірақ модельдің 29 түрі ғана (ион шаблондарының үлесін бөлу үшін).
nnls_weighted dev бөлігінде бірнеше салмақ пен фон нұсқасынан recall мен AUC бойынша таңдалды; test бөлігі бір рет өлшенді.

Өлшемдер (SuperLIBS): recall (оксид ≥ 1 wt %) және шулы газдарға жалған дабыл (eval_libs_species-тегідей);
AUC — элемент бағасы оксиді ≥ 1 wt % пеллеттерді оксиді ELEMENT_LOW-дан аз пеллеттерден қаншалықты ажыратады.
dev/test бөлінісі оксид құрамы бойынша (бірдей пеллеттер бір бөлікте), SPLIT_SEED = 2026.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from scipy.optimize import nnls
from scipy.special import expit
from scipy.stats import rankdata

from .eval_lab import load, predict, protocol_set
from .eval_libs_species import ABSENT, DEFAULT_FWHM_NM, ELEMENTS, rebin_to_grid
from .metrics import counts, prf
from .nist import load_database
from .synth import DX, GRID, N_POINTS, lab_species, lte_strengths, render_lines
from .train_libs import read_spectra

T_GRID = (6000.0, 8000.0, 10000.0, 12000.0, 14000.0)
FWHM_GRID = (1.0, 1.6, 2.5)  # нм; нақты спектр 1.3 нм тегістеледі
# нұсқа: (ион түрлері, салмақ ε (0 — салмақсыз), фон Гаусстарының саны, фон σ-сы нм)
VARIANTS = {"nnls": (False, 0.0, 8, 60.0), "nnls_weighted": (True, 0.01, 24, 20.0),
            "nnls_weighted29": (False, 0.01, 24, 20.0)}
SPLIT_SEED, DEV_FRACTION = 2026, 0.4
FA_TARGETS = (0.109, 0.01)  # v4-тің dev жалған дабылы (τ = 0.5) және қатаң режим
ELEMENT_LOW = {"Ti": 0.1, "Al": 0.5, "Fe": 0.5, "Mg": 0.1, "Ca": 0.1, "Na": 0.1, "K": 0.1}  # wt %; Si әрқашан көп


def templates(db, species, T, fwhm_nm, measured) -> np.ndarray:
    """(өлшенген нүктелер, түрлер) матрицасы: әр бағана — бір түрдің LTE спектрі, max = 1."""
    sigma = fwhm_nm / 2.3548 / DX
    half = int(4 * sigma) + 1
    kernel = np.exp(-0.5 * (np.arange(-half, half + 1) / sigma) ** 2)
    out = np.zeros((int(measured.sum()), len(species)))
    for j, name in enumerate(species):
        lines = db[name]
        st = lte_strengths(lines.ga.values, lines.wl_nm.values, lines.ek_ev.values, T)
        spec = np.convolve(render_lines(lines.wl_nm.values, st / st.max()), kernel, mode="same")[measured]
        if spec.max() > 0:
            out[:, j] = spec / spec.max()
    return out


class NnlsFitter:
    def __init__(self, db, species, measured=None, weight_eps=0.0, n_base=8, base_sigma=60.0,
                 t_grid=T_GRID, fwhm_grid=FWHM_GRID):
        self.species, self.weight_eps = list(species), weight_eps
        self.measured = np.ones(N_POINTS, bool) if measured is None else np.asarray(measured, bool)
        centres = np.linspace(GRID[0], GRID[-1], n_base)
        base = np.exp(-0.5 * ((GRID[:, None] - centres[None, :]) / base_sigma) ** 2)[self.measured]
        self.designs = [(T, w, np.hstack([templates(db, self.species, T, w, self.measured), base]))
                        for T in t_grid for w in fwhm_grid]

    def fit(self, spectrum):
        """-> (коэффициенттер c[түр], T, w): ең аз (салмақталған) қалдық берген (T, w) бойынша."""
        y = np.asarray(spectrum, float)[self.measured]
        weight = 1.0 / np.sqrt(y + self.weight_eps) if self.weight_eps > 0 else None
        best = None
        for T, w, A in self.designs:
            a, b = (A, y) if weight is None else (A * weight[:, None], y * weight)
            coef, residual = nnls(a, b, maxiter=20 * A.shape[1])
            if best is None or residual < best[0]:
                best = (residual, coef[: len(self.species)], T, w)
        return best[1], best[2], best[3]

    def scores(self, spectra) -> np.ndarray:
        return np.stack([self.fit(row)[0] for row in spectra])


def split_mask(oxides, split):
    """Оксид құрамы бірдей пеллеттер бөлінбейді; құрамдардың 40 %-ы dev, қалғаны test."""
    _, group = np.unique(oxides, axis=0, return_inverse=True)
    n = group.max() + 1
    order = np.random.default_rng(SPLIT_SEED).permutation(n)
    dev = np.isin(group, order[: int(round(n * DEV_FRACTION))])
    return {"all": np.ones(len(oxides), bool), "dev": dev, "test": ~dev}[split]


def auc(score, positive, negative) -> float:
    """Кездейсоқ оң пеллеттің бағасы кездейсоқ теріс пеллеттікінен жоғары болу ықтималдығы."""
    ranks = rankdata(np.r_[score[positive], score[negative]])
    n1, n0 = int(positive.sum()), int(negative.sum())
    return float((ranks[:n1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def element_report(scores, species, oxides, threshold) -> dict:
    """ELEMENTS бойынша recall (≥ 1 wt %), болмайтын түрлерге жалған дабыл, элемент бойынша AUC."""
    found_any = scores > threshold
    index = {s: i for i, s in enumerate(species)}
    recall, aucs, tp, support = {}, {}, 0, 0
    for j, (el, names) in enumerate(ELEMENTS.items()):
        cols = [index[s] for s in names if s in index]
        present = oxides[:, j] >= 1
        hit = found_any[:, cols].any(axis=1)[present]
        recall[el] = round(float(hit.mean()), 3) if present.any() else None
        tp, support = tp + int(hit.sum()), support + int(present.sum())
        low = oxides[:, j] < ELEMENT_LOW.get(el, 0.0)
        if present.any() and low.any():
            aucs[el] = round(auc(scores[:, cols].max(axis=1), present, low), 3)
    absent = [index[s] for s in ABSENT if s in index]
    return {"micro_recall": round(tp / max(support, 1), 4), "recall": recall,
            "false_alarm_any_absent": round(float(found_any[:, absent].any(axis=1).mean()), 4),
            "auc": aucs, "mean_auc": round(float(np.mean(list(aucs.values()))), 3) if aucs else None}


def threshold_for(scores, species, target_fa) -> float:
    """Жалған дабыл (кемінде бір «болмайтын» түр) target_fa-дан аспайтын ең төмен шек."""
    absent = [species.index(s) for s in ABSENT if s in species]
    worst = np.sort(scores[:, absent].max(axis=1))
    k = int(np.ceil((1 - target_fa) * len(worst))) - 1
    return float(worst[min(max(k, 0), len(worst) - 1)])


def fitter_for(db, variant, measured=None):
    ions, eps, n_base, base_sigma = VARIANTS[variant]
    return NnlsFitter(db, lab_species(db, ions=ions), measured, eps, n_base, base_sigma)


def evaluate_libs(db, data, checkpoint):
    wl, spectra, oxides, _ = read_spectra(data, labeled=True)
    X = rebin_to_grid(wl, spectra, smooth_fwhm_nm=DEFAULT_FWHM_NM)
    # өлшенген нүктелер барлық спектрде бірдей: спектрометр саңылаулары мен диапазоннан тысы нөл
    measured = rebin_to_grid(wl, np.ones((1, len(wl))), smooth_fwhm_nm=None)[0] > 0
    masks = {s: split_mask(oxides, s) for s in ("dev", "test")}
    methods = {}
    for variant in VARIANTS:
        fitter = fitter_for(db, variant, measured)
        methods[variant] = (fitter.species, {s: fitter.scores(X[m]) for s, m in masks.items()})
    if checkpoint:
        model, ck = load(checkpoint, sorted(db))
        methods["model"] = (ck["species"],
                            {s: expit(predict(model, torch.from_numpy(X[m])[:, None])[0]) for s, m in masks.items()})
    out = {"spectra": {s: int(m.sum()) for s, m in masks.items()}, "methods": {}}
    for method, (species, scores) in methods.items():
        rows = {}
        for fa in FA_TARGETS:
            tau = threshold_for(scores["dev"], species, fa)
            rows[f"dev_fa_{fa}"] = {"threshold": round(tau, 5),
                                    **{s: element_report(scores[s], species, oxides[m], tau) for s, m in masks.items()}}
        if method == "model":
            rows["threshold_0.5"] = {s: element_report(scores[s], species, oxides[m], 0.5) for s, m in masks.items()}
        out["methods"][method] = rows
    return out


def evaluate_synthetic(db, checkpoint, n=1000):
    """README синтетикалық хаттамасы (29 түр, 1–3 түр, LTE): NNLS шегі бөлек seed-те F1 бойынша таңдалады."""
    species = lab_species(db)
    tune_X, tune_Y, _ = protocol_set(db, max(n // 2, 1), 20261201, "lte", species)
    X, Y, _ = protocol_set(db, n, 20261116, "lte", species)

    def f1(pred, truth):
        c = counts(pred, truth)
        return prf(c["tp"].sum(), c["fp"].sum(), c["fn"].sum())[2]

    out = {}
    for variant in VARIANTS:
        fitter = fitter_for(db, variant)
        columns = [fitter.species.index(s) for s in species]  # ион шаблондары тек сәйкестендіруге қатысады
        tune = fitter.scores(tune_X[:, 0].numpy())[:, columns]
        test = fitter.scores(X[:, 0].numpy())[:, columns]
        taus = np.quantile(tune[tune > 0], np.linspace(0.02, 0.98, 97)) if (tune > 0).any() else [0.0]
        tau = max(taus, key=lambda t: f1(tune > t, tune_Y))
        out[variant] = {"threshold": round(float(tau), 5), "f1": round(f1(test > tau, Y), 4),
                        "exact": round(float(((test > tau) == Y).all(1).mean()), 4)}
    if checkpoint:
        model, ck = load(checkpoint, sorted(db))
        if ck["species"] == species:
            logits, _ = predict(model, X)
            out["model"] = {"threshold": 0.5, "f1": round(f1(logits > 0, Y), 4),
                            "exact": round(float(((logits > 0) == Y).all(1).mean()), 4)}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=Path("data/zenodo.10K_EARTH.2.4mJ.csv"))
    ap.add_argument("--checkpoint", default="checkpoints/spectral_net.pt", help="бос жол — модельсіз")
    ap.add_argument("--synthetic", action="store_true", help="SuperLIBS орнына синтетикалық тест")
    ap.add_argument("--n", type=int, default=1000, help="синтетикалық тест көлемі")
    a = ap.parse_args()
    db = load_database()
    if a.synthetic:
        out = evaluate_synthetic(db, a.checkpoint, a.n)
    else:
        if not a.data.is_file():
            ap.error(f"SuperLIBS CSV файлы табылмады: {a.data}")
        out = evaluate_libs(db, a.data, a.checkpoint)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
