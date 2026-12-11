import logging
import os
import shutil
import tempfile
from pathlib import Path

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException, UploadFile

import pipeline
from fuzzy import FuzzyModel

MODEL_PATH = Path(os.environ.get('MODEL_PATH', Path(__file__).with_name('model.joblib')))
app = FastAPI(title='EEG screening model service')
_bundle = None


def describe(model, f):
    """Per-recording measurements, plus what pushed this model's score up or down."""
    means = f.mean(axis=0)
    by_channel = {}
    for name, value in zip(pipeline.NAMES, means):
        kind, channel = name.rsplit('_', 1)
        by_channel.setdefault(kind, {})[channel] = float(value)
    out = {'bandsByChannel': {k: by_channel[k] for k in pipeline.BANDS},
           'thetaAlpha': float(np.mean(list(by_channel['theta_alpha'].values()))),
           'spectralEntropy': float(np.mean(list(by_channel['spec_entropy'].values())))}
    if isinstance(model, FuzzyModel):
        return out | model.explain(f, pipeline.MODEL_NAMES)
    steps = getattr(model, 'named_steps', {})
    # exact only for a linear model: contribution = coefficient x standardised value
    if {'standardscaler', 'selectkbest', 'logisticregression'} <= set(steps):
        z = steps['standardscaler'].transform(f).mean(axis=0)
        chosen = np.flatnonzero(steps['selectkbest'].get_support())
        effect = steps['logisticregression'].coef_[0] * z[chosen]
        top = np.argsort(-np.abs(effect))[:8]
        # connectivity names look like coh_alpha_F3-P4: feature 'coh_alpha', channel pair 'F3-P4'
        out['drivers'] = [{'feature': pipeline.MODEL_NAMES[chosen[i]].rsplit('_', 1)[0],
                           'channel': pipeline.MODEL_NAMES[chosen[i]].rsplit('_', 1)[1],
                           'effect': float(effect[i]), 'z': float(z[chosen[i]])} for i in top]
    return out


def load_model():
    """Loads model.joblib on first use. Only load a file you made: joblib can run code."""
    global _bundle
    if _bundle is None:
        if not MODEL_PATH.exists():
            raise HTTPException(503, 'No model yet: put model.joblib in ml_service')
        bundle = joblib.load(MODEL_PATH)
        if list(bundle['names']) != pipeline.MODEL_NAMES:
            raise HTTPException(500, 'Model was trained on different features than this service computes')
        if bundle.get('kind') == 'fuzzy_ts':
            bundle = {'model': FuzzyModel(bundle), 'names': bundle['names']}
        _bundle = bundle
    return _bundle


@app.get('/health')
def health():
    return {'ok': True, 'modelPresent': MODEL_PATH.exists()}


@app.post('/predict')
def predict(file: UploadFile):
    model = load_model()['model']
    suffix = Path(file.filename or '').suffix.lower()
    if suffix not in ('.set', '.edf'):
        raise HTTPException(400, 'Only .set or .edf files are accepted')
    with tempfile.TemporaryDirectory() as tmp:  # the upload is deleted afterwards
        path = Path(tmp) / f'recording{suffix}'
        with path.open('wb') as out:
            shutil.copyfileobj(file.file, out)
        try:
            raw, bads = pipeline.clean(pipeline.load(path))
        except pipeline.BadRecording as err:
            raise HTTPException(422, str(err)) from err
        except Exception as err:
            logging.exception('cleaning failed')
            raise HTTPException(500, 'Cleaning failed') from err
    windows, total = pipeline.make_windows(raw)
    kind = 'Fuzzy (3 rules), power + connectivity' if isinstance(model, FuzzyModel) else 'Non-fuzzy, power + connectivity'
    probs, extra = [], {}
    if len(windows):
        ad = list(model.classes_).index(1)  # 1 = Alzheimer's in the notebook
        f = pipeline.model_features(windows)
        probs = model.predict_proba(f)[:, ad].tolist()
        extra = describe(model, f)
    return {'windowProbs': probs, 'totalWindows': total, 'repairedChannels': bads, 'features': [], 'model': kind, **extra}
