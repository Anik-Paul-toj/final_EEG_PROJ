"""Same cleaning and features as the Colab notebook (steps 5-7 and 16). Change both together."""
import mne
import numpy as np
from mne.preprocessing import ICA
from mne_icalabel import label_components
from scipy.signal import welch

SEED = 42
CH = ['Fp1', 'Fp2', 'F3', 'F4', 'C3', 'C4', 'P3', 'P4', 'O1', 'O2',
      'F7', 'F8', 'T3', 'T4', 'T5', 'T6', 'Fz', 'Cz', 'Pz']
ALIASES = {'T7': 'T3', 'T8': 'T4', 'P7': 'T5', 'P8': 'T6'}
BANDS = dict(delta=(0.5, 4), theta=(4, 8), alpha=(8, 13), beta=(13, 30), gamma=(30, 45))
NAMES = [f'{k}_{c}' for k in list(BANDS) + ['theta_alpha', 'spec_entropy', 'mobility', 'complexity'] for c in CH]
PAIRS = np.triu_indices(len(CH), 1)
CON_NAMES = [f'coh_{b}_{CH[i]}-{CH[j]}' for b in BANDS for i, j in zip(*PAIRS)]
MODEL_NAMES = NAMES + CON_NAMES  # column order of model_features()


class BadRecording(ValueError):
    """The file cannot be used; the message is safe to show to the user."""


def load(path):
    reader = mne.io.read_raw_edf if str(path).lower().endswith('.edf') else mne.io.read_raw_eeglab
    try:
        raw = reader(path, preload=True)
    except Exception as err:
        raise BadRecording('Could not read the EEG file') from err
    canon = {c.lower(): c for c in CH} | {a.lower(): c for a, c in ALIASES.items()}
    rename = {}
    for name in raw.ch_names:
        key = name.lower().removeprefix('eeg ').split('-')[0].strip()
        if key in canon and canon[key] not in rename.values():
            rename[name] = canon[key]
    missing = [c for c in CH if c not in rename.values()]
    if missing:
        raise BadRecording('Missing channels: ' + ', '.join(missing))
    raw.pick(list(rename)).rename_channels(rename)
    raw.reorder_channels(CH)
    if raw.info['sfreq'] < 100:
        raise BadRecording('Sampling rate must be at least 100 Hz')
    if raw.n_times / raw.info['sfreq'] < 60:
        raise BadRecording('Recording is shorter than 60 seconds')
    raw.set_montage('standard_1020', match_case=False)
    return raw


def clean(raw):
    raw.filter(0.5, 45.0)
    raw.resample(250)
    s = np.log(raw.get_data().std(axis=1) + 1e-20)
    z = 0.6745 * (s - np.median(s)) / (np.median(np.abs(s - np.median(s))) + 1e-12)
    sd = raw.get_data().std(axis=1)
    ratio = sd / np.median(sd)
    # must also be clearly abnormal in size; large Fp1/Fp2 amplitude is blinks, which ICA handles
    flagged = [(abs(v), c) for c, v, r in zip(raw.ch_names, z, ratio)
               if abs(v) > 5 and (r < 0.5 or (r > 2 and c not in ('Fp1', 'Fp2')))]
    bads = [c for _, c in sorted(flagged, reverse=True)[:3]]
    raw.info['bads'] = bads
    if bads:
        raw.interpolate_bads(reset_bads=True)
    raw.set_eeg_reference('average')
    fit = raw.copy().filter(1.0, None)
    ica = ICA(n_components=18 - len(bads), method='infomax', fit_params=dict(extended=True),
              random_state=SEED, max_iter=500)
    ica.fit(fit)
    lab = label_components(fit, ica, method='iclabel')
    drop = [i for i, (l, p) in enumerate(zip(lab['labels'], lab['y_pred_proba']))
            if l not in ('brain', 'other') and p >= 0.8]
    ica.apply(raw, exclude=drop)
    return raw, bads


def make_windows(raw):
    """4 s windows, 50% overlap, dropping any over 150 uV peak-to-peak. Returns (microvolts, total)."""
    epochs = mne.make_fixed_length_epochs(raw, duration=4.0, overlap=2.0, preload=True)
    x = epochs.get_data()
    keep = np.ptp(x, axis=2).max(axis=1) < 150e-6
    return (x[keep] * 1e6).astype('float32').astype(float), len(x)


def features(x):
    f, p = welch(x, fs=250, nperseg=500, axis=-1)
    m = (f >= 0.5) & (f <= 45)
    f, p = f[m], p[..., m]
    pn = p / p.sum(-1, keepdims=True)
    bp = [pn[..., (f >= lo) & (f < hi)].sum(-1) for lo, hi in BANDS.values()]
    tar = np.log((bp[1] + 1e-12) / (bp[2] + 1e-12))
    ent = -(pn * np.log(pn + 1e-12)).sum(-1) / np.log(len(f))
    d1 = np.diff(x, axis=-1)
    d2 = np.diff(d1, axis=-1)
    mob = d1.std(-1) / (x.std(-1) + 1e-12)
    comp = (d2.std(-1) / (d1.std(-1) + 1e-12)) / (mob + 1e-12)
    return np.concatenate(bp + [tar, ent, mob, comp], axis=1)


def coherence(x):
    """Coherence of every channel pair per band, from 1 s segments (50% overlap) inside each window."""
    i, j = PAIRS
    win = np.hanning(250)
    f = np.fft.rfftfreq(250, 1 / 250)[:46]
    out = []
    for k in range(0, len(x), 64):
        seg = [x[k:k + 64, :, s:s + 250] for s in range(0, 751, 125)]
        S = np.stack([np.fft.rfft((e - e.mean(-1, keepdims=True)) * win, axis=-1)[..., :46] for e in seg])
        C = np.einsum('swcf,swdf->wcdf', S, S.conj(), optimize=True)
        P = np.real(np.einsum('wccf->wcf', C))
        coh = np.abs(C[:, i, j, :]) ** 2 / (P[:, i, :] * P[:, j, :] + 1e-20)
        out.append(np.concatenate([coh[..., (f >= lo) & (f < hi)].mean(-1) for lo, hi in BANDS.values()], axis=1))
    return np.concatenate(out).astype('float32')


def model_features(x):
    return np.hstack([features(x).astype('float32'), coherence(x)])
