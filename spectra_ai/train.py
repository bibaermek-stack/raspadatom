"""Оқыту скрипті.

  python -m spectra_ai.train --epochs 30                                  # лаборатория домені (200–900 нм)
  python -m spectra_ai.train --domain camera --epochs 30 --out checkpoints/camera_net.pt   # камера домені
  python -m spectra_ai.train --domain camera --epochs 8 --lr 1e-3 --init checkpoints/camera_net.pt   # жаңа домен/класқа дейін оқыту
  python -m spectra_ai.train --epochs 20 --max-species 8 --seed 2 --init checkpoints/spectral_net.pt   # көп элементті қоспалар (k ≤ 8)

Лаб. доменінде сызық интенсивтілігі әдепкіде LTE (g·A) бойынша; `--intensity rel` — бұрынғы NIST Rel (v1–v3).
Камера генераторы әзірге тек `rel`.
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import torch
import torch.nn.functional as F
from torch.utils.data import DataLoader

from .model import SpectralAttentionNet
from .nist import CSV_PATH, load_database
from .synth import N_POINTS, T_MAX, T_MIN, SyntheticSpectra, lab_species
from .synth_cam import CAM_N, CameraSpectra


def load_init(model, species, path):
    """Бұрынғы чекпойнттан бастау: түрлер аты бойынша сәйкестендіріліп, жаңа класс жолдары кездейсоқ қалады."""
    ck = torch.load(path, map_location="cpu", weights_only=False)
    old, sd = ck["species"], ck["state_dict"]
    cur = model.state_dict()
    for k, v in sd.items():
        if k.startswith("cls_head."):
            continue
        cur[k] = v
    w, b = cur["cls_head.weight"].clone(), cur["cls_head.bias"].clone()
    b[:] = -4.0                                       # жаңа класс: бастапқыда «жоқ»
    kept = 0
    for i, name in enumerate(species):
        if name in old:
            j = old.index(name)
            w[i], b[i] = sd["cls_head.weight"][j], sd["cls_head.bias"][j]
            kept += 1
    cur["cls_head.weight"], cur["cls_head.bias"] = w, b
    model.load_state_dict(cur)
    return kept


def save(path, model, species, m, a, n_points, epoch):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "species": species, "metrics": m, "domain": a.domain,
                "n_points": n_points, "num_layers": a.layers, "epoch": epoch,
                "max_species": 3 if a.domain == "camera" else a.max_species,
                "intensity": a.intensity, "self_abs": a.self_abs,
                "gap_prob": a.gap_prob, "pair_prob": a.pair_prob, "saha": a.saha,
                "decades": a.decades, "noise_floor": a.noise_floor, "response": a.response}, path)


def unpack(batch):
    x, y, t, *rest = batch
    mask = rest[0] if rest else torch.ones_like(t)
    return x, y, t, mask


def train_loader(ds, batch, workers):
    """Оқыту загрузчигі. `persistent_workers` әдейі қосылмаған: тұрақты жұмысшылар датасеттің бастапқы
    көшірмесін ұстайды да, `set_epoch()` оларға жетпейді, әр эпохада бірдей спектрлер қайталанады."""
    return DataLoader(ds, batch, shuffle=True, num_workers=workers)


@torch.no_grad()
def evaluate(model, loader, device):
    model.eval()
    tp = fp = fn = 0
    exact = n = 0
    t_err = t_n = 0.0
    empty_fp = n_empty = 0
    for batch in loader:
        x, y, t, mask = [b.to(device) for b in unpack(batch)]
        logits, t_pred = model(x)
        pred = (logits > 0).float()
        tp += (pred * y).sum().item()
        fp += (pred * (1 - y)).sum().item()
        fn += ((1 - pred) * y).sum().item()
        exact += (pred == y).all(1).sum().item()
        n += len(y)
        t_err += ((t_pred - t).abs() * mask).sum().item() * (T_MAX - T_MIN)
        t_n += mask.sum().item()
        empty = y.sum(1) == 0
        n_empty += empty.sum().item()
        empty_fp += ((pred.sum(1) > 0) & empty).sum().item()
    p = tp / max(tp + fp, 1)
    r = tp / max(tp + fn, 1)
    out = {"precision": p, "recall": r, "f1": 2 * p * r / max(p + r, 1e-9),
           "exact_match": exact / n, "T_MAE_K": t_err / max(t_n, 1)}
    if n_empty:
        out["empty_false_positive"] = empty_fp / n_empty
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--domain", choices=["full", "camera"], default="full")
    ap.add_argument("--data", default=str(CSV_PATH))
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--train-size", type=int, default=20000)
    ap.add_argument("--val-size", type=int, default=2000)
    ap.add_argument("--batch", type=int, default=64)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--layers", type=int, default=2)
    ap.add_argument("--out", default="checkpoints/spectral_net.pt")
    ap.add_argument("--init", default=None, help="бастапқы чекпойнт (fine-tune)")
    ap.add_argument("--max-species", type=int, default=3,
                    help="қоспадағы түрдің ең көп саны (лаб. домені). Нақты LIBS үлгілері көп элементті: 8 беріңіз")
    ap.add_argument("--intensity", choices=["lte", "rel"], default=None,
                    help="сызық интенсивтілігі: lab-та әдепкі lte, камерада тек rel")
    ap.add_argument("--self-abs", type=float, default=0.0,
                    help="өзіндік жұтылудың ең үлкен оптикалық тереңдігі (0 — өшірулі; lte ғана)")
    ap.add_argument("--gap-prob", type=float, default=0.0,
                    help="спектрге спектрометр саңылаулары мен диапазон шегін қою ықтималдығы (лаб. домені)")
    ap.add_argument("--ions", action="store_true",
                    help="v5 тәжірибелерінің 8 ион түрін де класс ретінде қосу (лаб. домені; әдепкіде 29 түр)")
    ap.add_argument("--pair-prob", type=float, default=0.0,
                    help="элементтің бейтарап/ион серігін қоспаға қосу ықтималдығы (лаб. домені)")
    ap.add_argument("--saha", action="store_true",
                    help="бейтарап пен ион сызықтарының қатынасы Саха теңдеуімен (n_e = 1e16–1e18 см⁻³); --ions керек")
    ap.add_argument("--decades", type=float, default=1.0,
                    help="түрлер қарқындылығының динамикалық диапазоны, дәреже (лаб. домені)")
    ap.add_argument("--noise-floor", type=float, default=0.002,
                    help="оқу шуының төменгі шегі; 0.002-ден төмен болса шу лог-біркелкі (лаб. домені)")
    ap.add_argument("--response", type=float, default=0.0,
                    help="кездейсоқ аспап сезімталдығы қисығының ln-σ-сы (0 — өшірулі; лаб. домені)")
    ap.add_argument("--seed", type=int, default=1,
                    help="оқыту деректерінің тұқымы (fine-tune кезінде басқасын беріңіз, валидация әрқашан 999)")
    a = ap.parse_args()
    cam = a.domain == "camera"
    if cam and a.max_species != 3:
        ap.error("--max-species камера доменінде жұмыс істемейді: оның генераторы 1–3 түрге арналған")
    a.intensity = a.intensity or ("rel" if cam else "lte")
    if cam and (a.intensity != "rel" or a.self_abs):
        ap.error("камера генераторы әзірге тек --intensity rel, --self-abs 0")
    if not (0 <= a.gap_prob <= 1 and 0 <= a.pair_prob <= 1):
        ap.error("--gap-prob, --pair-prob [0, 1] ауқымында болуы керек")
    if not (1 <= a.decades <= 4 and 0 < a.noise_floor <= 0.03):
        ap.error("--decades [1, 4], --noise-floor (0, 0.03] ауқымында болуы керек")
    if not 0 <= a.response <= 2:
        ap.error("--response [0, 2] ауқымында болуы керек")
    if cam and (a.gap_prob or a.pair_prob or a.decades != 1 or a.noise_floor != 0.002 or a.response or a.ions
                or a.saha):
        ap.error("--ions, --saha, --gap-prob, --pair-prob, --decades, --noise-floor, --response тек лаб. доменінде")
    if a.saha and (not a.ions or a.intensity != "lte" or a.pair_prob):
        ap.error("--saha --ions --intensity lte-мен, --pair-prob-сыз жұмыс істейді")
    if a.intensity == "rel" and a.self_abs:
        ap.error("--self-abs тек --intensity lte-мен жұмыс істейді")

    torch.manual_seed(0)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    db = load_database(a.data)
    ds_cls, n_points, t_weight = (CameraSpectra, CAM_N, 2.0) if cam else (SyntheticSpectra, N_POINTS, 5.0)
    kw = {} if cam else {"max_species": a.max_species, "intensity": a.intensity, "self_abs": a.self_abs,
                         "species": lab_species(db, a.ions)}
    aug = {} if cam else {"gap_prob": a.gap_prob, "pair_prob": a.pair_prob,
                          "decades": a.decades, "noise_floor": a.noise_floor, "response": a.response,
                          "saha": a.saha}
    train_ds = ds_cls(db, a.train_size, seed=a.seed, **kw, **aug)
    val_ds = ds_cls(db, a.val_size, seed=999, **kw)  # тұрақты валидация (аугментациясыз)
    species = train_ds.species
    print(f"Домен: {a.domain}, түрлер: {len(species)}, нүкте: {n_points}, құрылғы: {device}, "
          f"интенсивтілік: {a.intensity}, self_abs: {a.self_abs:g}, саңылау: {a.gap_prob:g}, серік: {a.pair_prob:g}, "
          f"диапазон: {a.decades:g}, шу: {a.noise_floor:g}, сезімталдық: {a.response:g}, Саха: {a.saha}")

    tl = train_loader(train_ds, a.batch, a.workers)
    vl = DataLoader(val_ds, 256, num_workers=a.workers)
    model = SpectralAttentionNet(len(species), n_points=n_points, num_layers=a.layers).to(device)
    if a.init:
        print(f"Бастапқы чекпойнт: {a.init}, ортақ түрлер: {load_init(model, species, a.init)}/{len(species)}")
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-2)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, a.lr, total_steps=a.epochs * len(tl))

    for ep in range(a.epochs):
        model.train()
        train_ds.set_epoch(ep)  # әр эпохада жаңа синтетикалық спектрлер
        t0, tot = time.time(), 0.0
        for batch in tl:
            x, y, t, mask = [b.to(device) for b in unpack(batch)]
            logits, t_pred = model(x)
            t_loss = (((t_pred - t) ** 2) * mask).sum() / mask.sum().clamp_min(1.0)
            loss = F.binary_cross_entropy_with_logits(logits, y) + t_weight * t_loss
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            tot += loss.item()
        m = evaluate(model, vl, device)
        extra = f" empty-FP {m['empty_false_positive']:.3f}" if "empty_false_positive" in m else ""
        print(f"ep {ep+1:2d}/{a.epochs} loss {tot/len(tl):.4f} | F1 {m['f1']:.3f} "
              f"P {m['precision']:.3f} R {m['recall']:.3f} exact {m['exact_match']:.3f} "
              f"T-MAE {m['T_MAE_K']:.0f} K{extra} | {time.time()-t0:.0f}s", flush=True)
        save(a.out + ".last", model, species, m, a, n_points, ep + 1)   # әр эпохада аралық сақтау

    save(a.out, model, species, m, a, n_points, a.epochs)
    print("Сақталды:", a.out)


if __name__ == "__main__":
    main()
