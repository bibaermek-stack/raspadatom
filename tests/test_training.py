"""Оқыту конвейерінің тесттері."""
import pytest

from spectra_ai.nist import load_database
from spectra_ai.synth import SyntheticSpectra
from spectra_ai.synth_cam import CameraSpectra
from spectra_ai.train import train_loader


@pytest.mark.parametrize("dataset", [SyntheticSpectra, CameraSpectra])
@pytest.mark.parametrize("workers", [0, 1])
def test_each_epoch_gets_new_spectra(dataset, workers):
    ds = dataset(load_database(), 8, seed=1)
    loader = train_loader(ds, 8, workers)                 # бір батч = бүкіл датасет
    epochs = []
    for epoch in range(3):
        ds.set_epoch(epoch)
        x = next(iter(loader))[0]
        epochs.append(sorted(x.flatten(1).sum(1).tolist()))   # shuffle ретіне тәуелсіз
    assert epochs[0] != epochs[1] != epochs[2]
