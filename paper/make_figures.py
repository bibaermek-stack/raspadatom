"""Мақала суреттері (Atomic Spectroscopy): барлығы жобаның нақты деректері мен модельдерінен.

Іске қосу (репо түбірінен):  python paper/make_figures.py
Нәтиже: paper/figures/Fig1..Fig6, GraphicalAbstract (JPEG, 300 dpi).

Деректер көздері:
  * data/nist_lines.csv, checkpoints/spectral_net.pt, checkpoints/camera_net.pt: қайта есептеледі;
  * v2 стресс-тест және SuperLIBS кестелері: README.md-дегі жазылған өлшемдер (SuperLIBS Zenodo-дан
    жүктелмейді, v2 чекпойнты репода жоқ), сондықтан кодта тұрақты мән ретінде берілген.
"""
from __future__ import annotations

import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from spectra_ai import eval_cam, eval_lab  # noqa: E402
from spectra_ai.metrics import counts, summarize  # noqa: E402
from spectra_ai.nist import load_database  # noqa: E402
from spectra_ai.synth import GRID, make_spectrum  # noqa: E402
from spectra_ai.synth_cam import CAM_GRID, make_camera_spectrum  # noqa: E402

OUT = ROOT / "paper" / "figures"
OUT.mkdir(parents=True, exist_ok=True)
plt.rcParams.update({
    "font.family": "serif", "font.serif": ["Liberation Serif", "Times New Roman", "DejaVu Serif"],
    "font.size": 9, "axes.labelsize": 9, "axes.titlesize": 9, "legend.fontsize": 8,
    "xtick.labelsize": 8, "ytick.labelsize": 8, "axes.linewidth": 0.7, "figure.dpi": 100,
    "mathtext.fontset": "stix",
})
C = {"v2": "#7f7f7f", "v3": "#1f4e79", "acc": "#c0392b", "g": "#2e7d32", "o": "#e08a00"}


def save(fig, name):
    p = OUT / f"{name}.jpg"
    fig.savefig(p, dpi=300, bbox_inches="tight", pad_inches=0.06, pil_kwargs={"quality": 92})
    plt.close(fig)
    print(name, p.stat().st_size // 1024, "KB")


def panel(ax, s):
    ax.text(-0.02, 1.04, s, transform=ax.transAxes, fontsize=11, fontweight="bold", va="bottom", ha="right")


db = load_database()
species = sorted(db)

# ---------------------------------------------------------------- Fig 1
fig, ax = plt.subplots(3, 1, figsize=(7.0, 6.4), gridspec_kw={"height_ratios": [1.0, 1.0, 1.0]})
cols = {"Na I": C["o"], "Hg I": C["v3"], "Ca I": C["g"], "H I": C["acc"]}
for sp, c in cols.items():
    d = db[sp]
    ax[0].vlines(d.wl_nm, 0, np.log10(d.rel.clip(lower=1)), color=c, lw=0.8, label=sp)
ax[0].set_xlim(200, 900); ax[0].set_ylabel("log$_{10}$ Rel. (NIST)")
ax[0].legend(ncol=4, frameon=False, loc="upper right")
panel(ax[0], "(a)")
rng = np.random.default_rng(7)
sp3 = ["Na I", "Hg I", "Ca I"]
for k, (T, w) in enumerate([(5000, 0.6), (10000, 1.5), (15000, 3.0)]):
    # бір қоспа, түрлі T және ажыратымдылық: make_spectrum ішіндегі физиканы тікелей қолданамыз
    from spectra_ai.synth import boltzmann_strengths, pseudo_voigt_kernel, render_lines, DX
    delta = np.zeros_like(GRID)
    for s, conc in zip(sp3, (1.0, 0.5, 0.25)):
        d = db[s]
        st = boltzmann_strengths(d.rel.values, d.ek_ev.values, T)
        delta += render_lines(d.wl_nm.values, st / st.max() * conc)
    sig = np.convolve(delta, pseudo_voigt_kernel(w / DX, 0.5), mode="same")
    sig /= sig.max()
    ax[1].plot(GRID, sig + 1.15 * (2 - k), color="k", lw=0.7)
    ax[1].text(905, 1.15 * (2 - k) + 0.1, f"T = {T} K\nFWHM = {w} nm", fontsize=7, va="bottom")
ax[1].set_xlim(200, 900); ax[1].set_yticks([]); ax[1].set_ylabel("Intensity (offset)")
panel(ax[1], "(b)")
for trial in range(200):
    s, y, t = make_spectrum(db, species, np.random.default_rng([3, trial]), max_species=3)
    if y.sum() == 3 and 8000 < 4000 + t * 11000 < 13000:
        break
ax[2].plot(GRID, s, color="k", lw=0.7)
names = [species[j] for j in np.flatnonzero(y)]
ax[2].set_xlim(200, 900); ax[2].set_xlabel("Wavelength (nm)"); ax[2].set_ylabel("Normalised intensity")
ax[2].text(0.99, 0.92, "label: " + ", ".join(names) + f"; T = {4000 + t * 11000:.0f} K", transform=ax[2].transAxes,
           ha="right", va="top", fontsize=8)
panel(ax[2], "(c)")
fig.tight_layout(rect=(0, 0, 0.93, 1)); save(fig, "Fig1")

# ---------------------------------------------------------------- Fig 2 (архитектура)
fig, ax = plt.subplots(figsize=(7.0, 2.9)); ax.set_xlim(0, 100); ax.set_ylim(0, 40); ax.axis("off")


def box(x, y, w, h, t, fc="#e8eef5", fs=7.5):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.3,rounding_size=1.2", fc=fc, ec="k", lw=0.7))
    ax.text(x + w / 2, y + h / 2, t, ha="center", va="center", fontsize=fs)


def arr(x0, y0, x1, y1):
    ax.add_patch(FancyArrowPatch((x0, y0), (x1, y1), arrowstyle="-|>", mutation_scale=8, lw=0.8, color="k"))


box(1, 14, 11, 12, "Spectrum\n$I$ (2048)\n$\\sqrt{I}$ channel", "#fdf2e0")
box(16, 14, 14, 12, "Conv1D $k$=7, 32\nBN, GELU\nMaxPool 4")
box(34, 14, 14, 12, "Conv1D $k$=5, 64\nBN, GELU\nMaxPool 4")
box(52, 14, 14, 12, "+ sinusoidal\nposition code\n128 tokens × 64", "#fdf2e0")
box(70, 14, 14, 12, "Transformer\nencoder × 2\n4 heads, pre-LN")
box(62, 30, 22, 6, "pooling: mean ‖ max (128-d)", "#f3f3f3", 6.8)
box(88.5, 22, 11, 8, "29 species\n(sigmoid)", "#e3f1e3")
box(88.5, 8, 11, 8, "$T$ (norm.)\n(regression)", "#e3f1e3")
for a, b in [(12.5, 16), (30.5, 34), (48.5, 52), (66.5, 70)]:
    arr(a, 20, b, 20)
arr(77, 26.5, 77, 29.7); arr(84.4, 20, 88.2, 25); arr(84.4, 20, 88.2, 13)
ax.text(1, 6, "Loss: BCE(species) + $w_T\\cdot$MSE($T$);  $w_T$ = 5 (lab) / 2 (camera);  AdamW, OneCycle;  81 790 parameters",
        fontsize=7.5, va="center")
ax.text(1, 2, "Input: 2048 points, 200–900 nm (lab)  |  1024 points, 380–780 nm (camera: 64 tokens)", fontsize=7.5, va="center")
save(fig, "Fig2")

# ---------------------------------------------------------------- Fig 3 (лаб. нәтижелері)
model, ck = eval_lab.load(ROOT / "checkpoints" / "spectral_net.pt", species)
X, Y, T = eval_lab.protocol_set(db, 4000, 20261116)
logits, c, terr = eval_lab.run(model, X, Y, T)
prob = 1 / (1 + np.exp(-logits))
Xs, Ys, Ts = eval_lab.stress_set(db, species, 2400, 20261116, 8)
_, cs, _ = eval_lab.run(model, Xs, Ys, Ts)
ks = np.arange(1, 9)
kk = Ys.sum(1).astype(int)
f1_v3 = [summarize(cs, np.flatnonzero(kk == k))["f1"] for k in ks]
ex_v3 = [summarize(cs, np.flatnonzero(kk == k))["exact"] for k in ks]
# v2 (чекпойнт репода жоқ): README стресс-тест кестесі
f1_v2 = [0.998, 0.983, 0.963, 0.925, 0.893, 0.836, 0.802, 0.758]
ex_v2 = [0.996, 0.932, 0.791, 0.537, 0.309, 0.124, 0.041, 0.003]
fig, ax = plt.subplots(1, 3, figsize=(7.3, 2.7), gridspec_kw={"width_ratios": [1, 1.5, 1]})
ax[0].plot(ks, f1_v2, "o--", color=C["v2"], ms=3.5, lw=1, label="F1, v2 (1–3 species)")
ax[0].plot(ks, f1_v3, "o-", color=C["v3"], ms=3.5, lw=1.2, label="F1, v3 (1–8 species)")
ax[0].plot(ks, ex_v2, "s--", color=C["v2"], mfc="none", ms=3.5, lw=1, label="exact match, v2")
ax[0].plot(ks, ex_v3, "s-", color=C["v3"], mfc="none", ms=3.5, lw=1.2, label="exact match, v3")
ax[0].axvspan(3.5, 8.5, color="#f5f5f5", zorder=0)
ax[0].set_xlabel("Species in mixture, $k$"); ax[0].set_ylabel("Score"); ax[0].set_ylim(0, 1.03)
ax[0].set_xticks(ks); ax[0].legend(frameon=False, fontsize=6.3, loc="lower left", bbox_to_anchor=(0.0, 0.0)); panel(ax[0], "(a)")
pred = logits > 0
tp, fp, fn = (pred & Y).sum(0), (pred & ~Y).sum(0), (~pred & Y).sum(0)
f1s = 2 * tp / np.maximum(2 * tp + fp + fn, 1)
order = np.argsort(f1s)
ax[1].bar(range(len(species)), f1s[order], color=C["v3"], width=0.75)
ax[1].set_xticks(range(len(species))); ax[1].set_xticklabels([species[i] for i in order], rotation=90, fontsize=6)
ax[1].set_ylim(0.9, 1.0); ax[1].set_ylabel("F1 per species"); panel(ax[1], "(b)")
edges = np.linspace(0, 1, 11)
mid, freq, w = [], [], []
for lo, hi in zip(edges[:-1], edges[1:]):
    m = (prob >= lo) & ((prob < hi) if hi < 1 else (prob <= hi))
    if m.sum() > 30:
        mid.append(prob[m].mean()); freq.append(Y[m].mean())
ax[2].plot([0, 1], [0, 1], color="0.6", lw=0.8, ls="--")
ax[2].plot(mid, freq, "o-", color=C["v3"], ms=3.5, lw=1.2)
ax[2].set_xlabel("Predicted probability"); ax[2].set_ylabel("Observed frequency"); ax[2].set_aspect("equal")
ax[2].text(0.05, 0.9, "synthetic test\nECE = 0.004", fontsize=7, va="top"); panel(ax[2], "(c)")
fig.tight_layout(); save(fig, "Fig3")

# ---------------------------------------------------------------- Fig 4 (камера құбыры + мысал спектр)
cam_model, cam_species = eval_cam.load(ROOT / "checkpoints" / "camera_net.pt")
fig = plt.figure(figsize=(7.3, 4.6))
ax = fig.add_axes([0.05, 0.62, 0.93, 0.24]); ax.set_xlim(0, 100); ax.set_ylim(3, 17); ax.axis("off")
steps = ["Grating +\ncamera\n(photo / webcam)", "Band finding\n(PCA chroma),\nor manual ROI", "Profile\nsRGB→linear,\nbackground",
         "Calibration\nCFL lines (colour\nchecked), quadratic", "Resample\n380–780 nm,\n1024 points", "CNN–Transformer\n+ line-match\nconfirmation"]
x = 0.5
for i, t in enumerate(steps):
    box(x, 4, 14.5, 12, t, "#e8eef5" if i < 5 else "#e3f1e3", 6.8)
    if i < len(steps) - 1:
        arr(x + 14.7, 10, x + 16.3, 10)
    x += 16.6
panel(ax, "(a)")
rng = np.random.default_rng(11)
sel = {}
for trial in range(4000):
    out = make_camera_spectrum(db, cam_species, np.random.default_rng([11, trial]), return_meta=True)
    meta = out[-1]
    if meta["k"] == 2 and not meta["cfl"] and meta["fwhm_nm"] < 6 and meta["cal_err_nm"] < 3:
        sel = dict(spec=out[0], y=out[1], meta=meta); break
cfl_idx = cam_species.index("CFL")
for trial in range(4000):
    out = make_camera_spectrum(db, cam_species, np.random.default_rng([12, trial]), return_meta=True)
    if out[-1]["cfl"]:
        sel_cfl = dict(spec=out[0], y=out[1], meta=out[-1]); break
for j, (d, tag, lab) in enumerate([(sel, "(b)", "synthetic camera spectrum, mixture"), (sel_cfl, "(c)", "synthetic CFL source")]):
    a = fig.add_axes([0.08 + j * 0.49, 0.1, 0.4, 0.34])
    a.plot(CAM_GRID, d["spec"], color="k", lw=0.7)
    with torch.no_grad():
        lg, _ = cam_model(torch.from_numpy(d["spec"])[None, None])
    pr_ = torch.sigmoid(lg)[0].numpy()
    top = np.argsort(-pr_)[:3]
    truth = [cam_species[i] for i in np.flatnonzero(d["y"])]
    a.set_xlabel("Wavelength (nm)"); a.set_ylabel("Normalised intensity")
    a.text(0.98, 0.97, f"{lab}\ntrue: {', '.join(truth)}\nFWHM {d['meta']['fwhm_nm']:.1f} nm, cal. error {d['meta']['cal_err_nm']:.1f} nm\n"
           + "model: " + ", ".join(f"{cam_species[i]} {pr_[i]*100:.0f}%" for i in top),
           transform=a.transAxes, ha="right", va="top", fontsize=6.6)
    a.set_ylim(0, 1.6); panel(a, tag)
save(fig, "Fig4")

# ---------------------------------------------------------------- Fig 5 (нақты LIBS, SuperLIBS)
els = ["Si", "Ti", "Al", "Fe", "Mg", "Ca", "Na", "K"]
v2 = [0.978, 0.000, 0.000, 0.001, 0.876, 0.935, 1.000, 0.000]   # README: «Нақты LIBS-та тексеру»
v3 = [1.000, 0.000, 0.232, 0.869, 0.999, 0.997, 1.000, 0.015]
fig, ax = plt.subplots(1, 2, figsize=(7.0, 2.7), gridspec_kw={"width_ratios": [2.2, 1]})
xx = np.arange(len(els))
ax[0].bar(xx - 0.2, v2, 0.38, color=C["v2"], label="v2 (1–3 species)")
ax[0].bar(xx + 0.2, v3, 0.38, color=C["v3"], label="v3 (1–8 species)")
ax[0].set_xticks(xx); ax[0].set_xticklabels(els); ax[0].set_ylabel("Detection frequency\n(oxide ≥ 1 wt %)")
ax[0].set_ylim(0, 1.15); ax[0].legend(frameon=False, ncol=2, loc="upper center"); panel(ax[0], "(a)")
ax[1].bar([0, 1], [0.483, 0.286], color=[C["v2"], C["v3"]], width=0.55)
ax[1].set_xticks([0, 1]); ax[1].set_xticklabels(["v2", "v3"]); ax[1].set_ylabel("Hg I false-alarm rate")
ax[1].set_ylim(0, 0.6); panel(ax[1], "(b)")
for i, v in enumerate([0.483, 0.286]):
    ax[1].text(i, v + 0.015, f"{v*100:.1f} %", ha="center", fontsize=8)
fig.tight_layout(); save(fig, "Fig5")

# ---------------------------------------------------------------- Fig 6 (камера моделі, шарттар бойынша)
import json
cam = json.load(open(ROOT / "paper" / "results" / "eval_cam.json"))
fig, ax = plt.subplots(1, 3, figsize=(7.3, 2.6))
for a, key, ttl, tag in [(ax[0], "by_fwhm_nm", "Line width FWHM (nm)", "(a)"), (ax[1], "by_calibration_error_nm", "Calibration error (nm)", "(b)"),
                         (ax[2], "by_species_count", "Species in source, $k$", "(c)")]:
    d = cam[key]; ks_ = list(d)
    xx = np.arange(len(ks_))
    a.bar(xx - 0.27, [d[k]["precision"] for k in ks_], 0.27, color="#7aa6c9", label="precision")
    a.bar(xx, [d[k]["recall"] for k in ks_], 0.27, color=C["acc"], label="recall")
    a.bar(xx + 0.27, [d[k]["f1"] for k in ks_], 0.27, color=C["v3"], label="F1")
    a.set_xticks(xx); a.set_xticklabels(ks_); a.set_xlabel(ttl); a.set_ylim(0, 1); panel(a, tag)
ax[0].set_ylabel("Score")
h, l = ax[0].get_legend_handles_labels()
fig.tight_layout(rect=(0, 0, 1, 0.93)); fig.legend(h, l, loc="upper center", ncol=3, frameon=False, fontsize=8); save(fig, "Fig6")

# ---------------------------------------------------------------- Graphical abstract
fig, ax = plt.subplots(figsize=(7.0, 3.0)); ax.set_xlim(0, 100); ax.set_ylim(0, 42); ax.axis("off")
box(1, 24, 18, 13, "NIST ASD\n29 species\n5170 lines", "#fdf2e0", 8)
box(24, 24, 20, 13, "Physics-based\nspectrum generator\n(Boltzmann, Voigt,\nnoise, calibration)", "#e8eef5", 7)
box(49, 24, 20, 13, "Compact\nCNN–Transformer\n81.8 k parameters\nspecies + $T$", "#e3f1e3", 8)
box(74, 24, 25, 13, "Targets: lab LIBS\n(1–8 species) and\ngrating-camera spectra\n(380–780 nm)", "#f3e8f5", 7.5)
for a, b in [(19.3, 24), (44.3, 49), (69.3, 74)]:
    arr(a, 30.5, b, 30.5)
ax.text(50, 18, "Synthetic test (4000 spectra, 1–3 species):  F1 = 0.988,  exact match 95.3 %,  $T$ MAE = 585 K", ha="center", fontsize=8)
ax.text(50, 12, "Real LIBS (2503 spectra, not used in training):  Si, Mg, Ca, Na, Fe detected;  K, Ti, Al missed;  Hg I false alarm 28.6 %",
        ha="center", fontsize=7.5, color=C["acc"])
ax.text(50, 6, "Camera model (synthetic):  F1 = 0.76;  real photos: n = 2 (diagnostic only)", ha="center", fontsize=8)
save(fig, "GraphicalAbstract")
