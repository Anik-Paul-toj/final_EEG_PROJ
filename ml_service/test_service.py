import joblib
import mne
import numpy as np
from fastapi.testclient import TestClient
from sklearn.dummy import DummyClassifier

import app as service
import pipeline


def edf(path, channels, seconds=90):
    rng = np.random.default_rng(0)
    data = rng.standard_normal((len(channels), 250 * seconds)) * 10e-6
    mne.export.export_raw(path, mne.io.RawArray(data, mne.create_info(channels, 250, 'eeg')), overwrite=True)
    return path


def post(path):
    with open(path, 'rb') as f:
        return TestClient(service.app).post('/predict', files={'file': (path.name, f)})


def use_model(monkeypatch, path):
    monkeypatch.setattr(service, 'MODEL_PATH', path)
    monkeypatch.setattr(service, '_bundle', None)


def test_no_model_gives_503(tmp_path, monkeypatch):
    use_model(monkeypatch, tmp_path / 'missing.joblib')
    assert post(edf(tmp_path / 'a.edf', pipeline.CH)).status_code == 503


def test_full_path_with_placeholder_model(tmp_path, monkeypatch):
    # DummyClassifier is only a test stand-in, never saved into the project
    dummy = DummyClassifier(strategy='prior').fit(np.zeros((4, len(pipeline.MODEL_NAMES))), [0, 1, 1, 1])
    joblib.dump({'model': dummy, 'names': pipeline.MODEL_NAMES}, tmp_path / 'm.joblib')
    use_model(monkeypatch, tmp_path / 'm.joblib')
    body = post(edf(tmp_path / 'a.edf', pipeline.CH)).json()
    assert body['totalWindows'] == 44 and body['model']
    assert body['windowProbs'] and set(body['windowProbs']) == {0.75}
    missing = post(edf(tmp_path / 'b.edf', pipeline.CH[:-1]))
    assert missing.status_code == 422 and 'Pz' in missing.json()['detail']


def test_fuzzy_model_is_served(tmp_path, monkeypatch):
    # random weights: checks the plumbing only
    n, rng = len(pipeline.MODEL_NAMES), np.random.default_rng(0)
    arrays = dict(kind='fuzzy_ts', names=pipeline.MODEL_NAMES, order=rng.permutation(n)[:20],
                  mean=np.zeros(20), scale=np.ones(20), w=rng.standard_normal((3, 20)) / 10, b=np.zeros(3),
                  centres=rng.standard_normal((3, 8)), widths=np.ones((3, 8)))
    joblib.dump(arrays, tmp_path / 'f.joblib')
    use_model(monkeypatch, tmp_path / 'f.joblib')
    body = post(edf(tmp_path / 'a.edf', pipeline.CH)).json()
    assert all(0 <= p <= 1 for p in body['windowProbs'])
    assert len(body['rules']) == 3 and abs(sum(r['firing'] for r in body['rules']) - 1) < 1e-5
    assert len(body['drivers']) == 8
