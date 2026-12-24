"""Лаборатория моделі ықтималдықтарының калибрлеуін тексеру: температуралық масштабтау (және салыстыру үшін Platt).

  python -m spectra_ai.eval_calibration [--checkpoint checkpoints/spectral_net.pt] [--data data/zenodo.10K_EARTH.2.4mJ.csv]

Алдын ала шарт (docs/PLAN.md, 8.3): SuperLIBS dev бөлігінде табылған T-мен ECE азаюы керек, ал анықтау шегі (0.5)
өзгермегендіктен recall сол қалпында. Параметрлер dev-те (NLL бойынша) табылады, test бөлігі тек өлшенеді.

SuperLIBS-та сенімді белгі тек екі топта бар (eval_libs_species): 8 негізгі элемент, оксид ≥ 1 wt % (оң жағдай;
элемент ықтималдығы — бейтарап пен ион түрінің үлкені), және пеллетте болуы мүмкін емес түрлер (теріс жағдай).
Синтетикалық бөлікте барлық түр бойынша белгі дәл: dev пен test бөлек тұқымды жаңа спектрлер, k = 1..3 түр.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from scipy.optimize import minimize, minimize_scalar
from scipy.special import expit

from .baseline_nnls import split_mask
from .eval_lab import load, predict, protocol_set
from .eval_libs_species import ABSENT, ELEMENTS, rebin_to_grid
from .metrics import ece
from .nist import load_database
from .train_libs import read_spectra

SEED_DEV, SEED_TEST = 20261224, 20261225  # оқыту, валидация және басқа бағалау тұқымдарынан бөлек


def nll(logits, y) -> float:
    z, y = np.asarray(logits, float), np.asarray(y, float)
    return float(np.mean(np.logaddexp(0.0, z) - z * y))


def fit_temperature(logits, y) -> float:
    """NLL-ді ең кіші ететін T > 0 (ықтималдық = sigmoid(логит / T)). T шешім шегін (логит 0) өзгертпейді."""
    z = np.asarray(logits, float)
    res = minimize_scalar(lambda t: nll(z / np.exp(t), y), bounds=(np.log(0.05), np.log(20.0)), method="bounded")
    return float(np.exp(res.x))


def fit_platt(logits, y) -> tuple[float, float]:
    """sigmoid(a·логит + b): екі параметрлі нұсқа (шешім шегі −b/a-ға жылжиды), тек салыстыру үшін."""
    z, y = np.asarray(logits, float), np.asarray(y, float)

    def loss(w):
        q = w[0] * z + w[1]
        d = expit(q) - y
        return nll(q, y), np.array([np.mean(d * z), np.mean(d)])

    res = minimize(loss, np.array([1.0, 0.0]), jac=True, method="BFGS")
    return float(res.x[0]), float(res.x[1])


def scores(logits, y) -> dict:
    p = expit(np.asarray(logits, float))
    return {"ece": round(ece(p, y), 4), "nll": round(nll(logits, y), 4), "brier": round(float(np.mean((p - y) ** 2)), 4)}


def libs_pairs(logits, species, oxide_wt):
    """Сенімді белгісі бар (спектр, элемент не түр) жұптары: логиттер, белгілер, атаулар."""
    index = {s: i for i, s in enumerate(species)}
    z, y, names = [], [], []
    for j, (element, kinds) in enumerate(ELEMENTS.items()):
        columns = [index[s] for s in kinds if s in index]
        present = oxide_wt[:, j] >= 1
        if columns:
            z.append(logits[present][:, columns].max(axis=1))
            y.append(np.ones(int(present.sum())))
            names.append(np.full(int(present.sum()), element))
    for s in ABSENT:
        if s in index:
            z.append(logits[:, index[s]])
            y.append(np.zeros(len(logits)))
            names.append(np.full(len(logits), s))
    return np.concatenate(z), np.concatenate(y), np.concatenate(names)


def _report(dev, test, t, platt) -> dict:
    a, b = platt
    return {split: {"pairs": int(y.size), "raw": scores(z, y), "temperature": scores(z / t, y), "platt": scores(a * z + b, y)}
            for split, (z, y) in (("dev", dev), ("test", test))}


def evaluate(checkpoint, data: Path | None = None, n: int = 4000) -> dict:
    db = load_database()
    model, ck = load(checkpoint, sorted(db))
    species = ck["species"]
    synth = []
    for seed in (SEED_DEV, SEED_TEST):
        X, Y, _ = protocol_set(db, n, seed, ck.get("intensity", "rel"), species)
        synth.append((predict(model, X)[0].ravel(), Y.astype(float).ravel()))
    t, platt = fit_temperature(*synth[0]), fit_platt(*synth[0])
    out = {"checkpoint": str(checkpoint), "synthetic": {"T": round(t, 3), "platt": [round(v, 3) for v in platt],
                                                        **_report(*synth, t, platt)}}
    if data is None:
        return out
    wl, spectra, oxides, _ = read_spectra(data, labeled=True)
    logits = predict(model, torch.from_numpy(rebin_to_grid(wl, spectra))[:, None])[0]
    real = {}
    for split in ("dev", "test"):
        mask = split_mask(oxides, split)
        real[split] = libs_pairs(logits[mask], species, oxides[mask])
    pairs = [real[s][:2] for s in ("dev", "test")]
    t, platt = fit_temperature(*pairs[0]), fit_platt(*pairs[0])
    z, y, names = real["test"]
    keep = names != "Ti"
    out["superlibs"] = {"T": round(t, 3), "platt": [round(v, 3) for v in platt], **_report(*pairs, t, platt),
                        "test_ece_without_Ti": {"raw": round(ece(expit(z[keep]), y[keep]), 4),
                                                "temperature": round(ece(expit(z[keep] / t), y[keep]), 4)},
                        "test_mean_probability": {str(k): round(float(expit(z[names == k]).mean()), 3)
                                                  for k in dict.fromkeys(names)}}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--checkpoint", default="checkpoints/spectral_net.pt")
    ap.add_argument("--data", type=Path, help="SuperLIBS CSV (берілмесе, тек синтетика)")
    ap.add_argument("--n", type=int, default=4000, help="синтетикалық dev мен test спектрлерінің саны")
    a = ap.parse_args()
    if a.data is not None and not a.data.is_file():
        ap.error(f"SuperLIBS CSV файлы табылмады: {a.data}")
    print(json.dumps(evaluate(a.checkpoint, a.data, a.n), ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
