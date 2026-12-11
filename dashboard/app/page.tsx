'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import type { Case, Status } from '../lib/types.ts';
import { BandPower, Drivers, Histogram, ScoreGauge, Timeline, WindowMix } from './charts.tsx';

const LABEL: Record<Status, string> = {
  LOW: 'Low: control-like pattern', REVIEW: 'Needs review: model is unsure',
  REFER: 'Refer to specialist', 'RE-RECORD': 'Re-record: too little clean signal',
};
const ELECTRODES: Record<string, [number, number]> = {
  Fp1:[80,28], Fp2:[120,28], F7:[42,60], F3:[70,64], Fz:[100,62], F4:[130,64], F8:[158,60],
  T3:[28,100], C3:[64,100], Cz:[100,100], C4:[136,100], T4:[172,100],
  T5:[42,140], P3:[70,136], Pz:[100,138], P4:[130,136], T6:[158,140], O1:[80,172], O2:[120,172],
};

const FEATURE: Record<string, string> = {
  delta: 'Delta power', theta: 'Theta power', alpha: 'Alpha power', beta: 'Beta power', gamma: 'Gamma power',
  theta_alpha: 'Theta/alpha ratio', spec_entropy: 'Spectral entropy', mobility: 'Hjorth mobility', complexity: 'Hjorth complexity',
};
const BAND_HZ: Record<string, string> = { delta: '0.5–4', theta: '4–8', alpha: '8–13', beta: '13–30', gamma: '30–45' };

const REGION: Record<string, string> = { Fp: 'Front of forehead', F: 'Frontal', C: 'Central', P: 'Parietal', O: 'Occipital (back)', T: 'Temporal (side)' };
const where = (name: string) => {
  const region = REGION[name.startsWith('Fp') ? 'Fp' : name[0]];
  const n = name.slice(-1);
  return `${region}, ${n === 'z' ? 'midline' : Number(n) % 2 ? 'left side' : 'right side'}`;
};

function ScalpMap({ c }: { c: Case }) {
  const [view, setView] = useState('drivers');
  const [hover, setHover] = useState<string | null>(null);
  const band = view === 'drivers' ? undefined : c.bandsByChannel?.[view];
  const values = band ? Object.values(band) : [];
  const min = Math.min(...values), max = Math.max(...values);
  const effects: Record<string, number> = {};
  c.drivers?.forEach((d) => { effects[d.channel] = (effects[d.channel] ?? 0) + d.effect; });
  const marked = new Set(c.features.flatMap((f) => f.channels));

  const colour = (name: string) => {
    if (band) return `hsl(217 75% ${92 - ((band[name] - min) / (max - min || 1)) * 55}%)`;
    if (effects[name]) return effects[name] > 0 ? '#d9480f' : '#2b8a3e';
    return marked.has(name) ? '#d9480f' : '#fff';
  };
  return (
    <>
      {c.bandsByChannel && (
        <select value={view} onChange={(e) => setView(e.target.value)} aria-label="Map view">
          <option value="drivers">What moved the score</option>
          {Object.keys(BAND_HZ).map((b) => <option key={b} value={b}>{FEATURE[b]} ({BAND_HZ[b]} Hz)</option>)}
        </select>
      )}
      <div className="scalp-wrap">
      <svg className="scalp" viewBox="-4 -4 208 208" role="img" aria-label="Electrode map">
        <circle cx="100" cy="100" r="92" fill="none" stroke="#9aa6b2" />
        <path d="M90 9 L100 0 L110 9" fill="none" stroke="#9aa6b2" />
        {Object.entries(ELECTRODES).map(([name, [x, y]]) => {
          const fill = colour(name);
          const dark = band ? (band[name] - min) / (max - min || 1) > 0.55 : fill !== '#fff';
          const repaired = c.repairedChannels.includes(name);
          return (
            <g key={name} tabIndex={0} aria-label={`${name}, ${where(name)}`} onMouseEnter={() => setHover(name)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(name)} onBlur={() => setHover(null)}>
              <circle cx={x} cy={y} r="12" fill={fill} stroke={repaired ? '#16202a' : '#5b6875'} strokeWidth={repaired ? 2.5 : 1} strokeDasharray={repaired ? '3' : ''} />
              <text x={x} y={y + 3} textAnchor="middle" fontSize="8.5" fill={dark ? '#fff' : '#16202a'}>{name}</text>
            </g>
          );
        })}
      </svg>
      {hover && (() => {
        const [x, y] = ELECTRODES[hover];
        const own = c.drivers?.filter((d) => d.channel === hover) ?? [];
        return (
          <div className="tip" style={{ top: `${((y + 20) / 208) * 100}%`, left: x > 100 ? 'auto' : 0, right: x > 100 ? 0 : 'auto' }}>
            <b>{hover}</b> · {where(hover)}
            {c.bandsByChannel && Object.entries(c.bandsByChannel).map(([b, by]) => (
              <div key={b} className={b === view ? 'on' : ''}>{FEATURE[b]} ({BAND_HZ[b]} Hz): {(by[hover] * 100).toFixed(1)}%</div>
            ))}
            {own.map((d) => <div key={d.feature}>{FEATURE[d.feature] ?? d.feature}: {Math.abs(d.z).toFixed(2)} SD {d.z > 0 ? 'above' : 'below'} average, pushed {Math.abs(d.effect).toFixed(2)} towards {d.effect > 0 ? 'AD' : 'healthy'}</div>)}
            {!own.length && c.drivers && <div>Not among the top score drivers.</div>}
            {!c.bandsByChannel && <div>No measurements saved for this case.</div>}
            {c.repairedChannels.includes(hover) && <div>Noisy channel: rebuilt from its neighbours.</div>}
          </div>
        );
      })()}
      </div>
      <p className="muted">{band ? 'Darker = more power at that electrode.' : 'Orange: pushed towards AD. Green: pushed towards healthy.'} Dashed ring: repaired. Hover an electrode for details.<br />Letters: F frontal, C central, P parietal, O occipital, T temporal. Odd numbers left, even right, z middle.</p>
    </>
  );
}

function ModelDetails({ c }: { c: Case }) {
  const bands = c.bandsByChannel && Object.entries(c.bandsByChannel).map(([b, by]) => ({
    label: FEATURE[b].replace(' power', ''), value: Object.values(by).reduce((a, x) => a + x, 0) / Object.values(by).length,
  }));
  return (
    <>
      <div className="card">
        <h2>What moved the score</h2>
        {c.drivers?.length ? (
          <>
            <Drivers rows={c.drivers.map((d) => ({ label: `${FEATURE[d.feature] ?? d.feature} · ${d.channel}`, effect: d.effect, z: d.z }))} />
            <p className="muted">↑ / ↓: above or below the training average. Shows how this model decided, not a cause.</p>
          </>
        ) : c.features.length ? <ul>{c.features.map((f) => <li key={f.name}>{f.name} {f.direction} than controls ({f.channels.join(', ')})</li>)}</ul>
          : <p className="muted">Not available for this case. Upload it again with the updated model service.</p>}
      </div>
      <div className="card">
        <h2>Brain wave power</h2>
        {bands ? (
          <>
            <BandPower rows={bands} />
            <p className="muted">Theta/alpha (log): <b>{c.thetaAlpha?.toFixed(2)}</b> · Spectral entropy: <b>{c.spectralEntropy?.toFixed(2)}</b></p>
          </>
        ) : <p className="muted">Not available for this case.</p>}
      </div>
    </>
  );
}

const review = (c: Case) => (c.status === 'LOW' ? 'Not required' : c.acknowledgedAt ? `Acknowledged by ${c.acknowledgedBy ?? 'unknown'} on ${new Date(c.acknowledgedAt).toLocaleString()}` : 'Waiting for review');

function Report({ c, onAck }: { c: Case; onAck: (name: string) => void }) {
  const unusable = c.status === 'RE-RECORD';
  const stats = [
    ['AD score', unusable ? '—' : c.score.toFixed(2), 'Average score of all clean windows. 0 = like healthy controls, 1 = like the Alzheimer’s group.'],
    ['Agreement', unusable ? '—' : `${Math.round(c.agreement * 100)}%`, 'Share of windows on the same side of 0.5 as the average.'],
    ['Clean windows', `${c.windowProbs.length}/${c.totalWindows}`, '4-second pieces kept after removing noisy ones.'],
    ['Repaired', String(c.repairedChannels.length), c.repairedChannels.length ? `Rebuilt channels: ${c.repairedChannels.join(', ')}` : 'No channel needed rebuilding.'],
  ];
  return (
    <>
      <div className="card summary">
        <div className="top">
          <div>
            <div className={`status ${c.status}`}>{LABEL[c.status]}</div>
            <div className="muted">{c.caseId}{c.demo && ' · DEMO'} · {c.fileName} · {new Date(c.createdAt).toLocaleString()}</div>
          </div>
          <div className="review">
            <span>{review(c)}</span>
            {c.status !== 'LOW' && !c.acknowledgedAt && (
              <form onSubmit={(e) => { e.preventDefault(); onAck(String(new FormData(e.currentTarget).get('name'))); }}>
                <input name="name" placeholder="Your name" aria-label="Your name" maxLength={60} required />
                <button>Acknowledge</button>
              </form>
            )}
          </div>
          <div className="stats">{stats.map(([k, v, help]) => (
            <div key={k} className="stat-item" tabIndex={0}>
              <span className="muted">{k} ⓘ</span><b>{v}</b>
              <div className="stat-tip" role="tooltip">{help}</div>
            </div>
          ))}</div>
        </div>
      </div>
      <div className="overview">
        {!unusable && <div className="card"><h2>Score</h2><ScoreGauge score={c.score} /></div>}
        {!unusable && <div className="card"><h2>Spread of window scores</h2><Histogram probs={c.windowProbs} /></div>}
        <div className="card"><h2>Windows by score</h2><WindowMix probs={c.windowProbs} /></div>
      </div>
      <div className="card"><h2>Score over time</h2><Timeline probs={c.windowProbs} /></div>
      <div className="details">
        <div className="card"><h2>Electrode map</h2><ScalpMap key={c.id} c={c} /></div>
        <ModelDetails c={c} />
      </div>
    </>
  );
}

const LOAD_ERROR = 'Could not load cases';

export default function Page() {
  const [cases, setCases] = useState<Case[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const current = cases.find((c) => c.id === selected) ?? cases[0] ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demo, setDemo] = useState<boolean | null>(null); // null until the server answers
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then((s) => setDemo(s.demo)).catch(() => {});
  }, []);

  // reload every 5 s so acknowledgements made in Telegram appear
  useEffect(() => {
    const load = () => fetch('/api/cases').then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((all: Case[]) => { setCases(all); setError((e) => (e === LOAD_ERROR ? '' : e)); })
      .catch(() => setError(LOAD_ERROR));
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);

  async function acknowledge(id: string, name: string) {
    setError('');
    try {
      const res = await fetch('/api/cases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setCases((all) => all.map((c) => (c.id === id ? { ...c, ...body } : c)));
    } catch (err) { setError((err as Error).message); }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/analyze', { method: 'POST', body: new FormData(e.currentTarget) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setCases((all) => [body, ...all]); setSelected(body.id);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <main>
      <header><h1>Alzheimer’s EEG Screening <span>Uncertainty-Aware Decision Support</span></h1></header>
      <div className="stack sidebar">
        <form className="card" onSubmit={submit}>
          <h2>New recording</h2>
          <p className="muted">19-channel, eyes-closed EEG</p>
          <label>Case ID<input name="caseId" placeholder="CASE-0042" required /></label>
          <label
            className={`drop${dragging ? ' dragging' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault(); setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f && fileRef.current) {
                const dt = new DataTransfer(); dt.items.add(f);
                fileRef.current.files = dt.files;
                setFileName(f.name);
              }
            }}
          >
            EEG file
            <small>{fileName ? `Selected: ${fileName}` : 'Drag & drop .set or .edf here, or click to browse (up to 200 MB)'}</small>
            <input ref={fileRef} name="file" type="file" accept=".set,.edf" required onChange={(e) => setFileName(e.target.files?.[0]?.name ?? '')} />
          </label>
          {demo && <label>Demo scenario
            <select name="scenario" defaultValue="auto">
              <option value="auto">Auto</option><option value="low">Low</option><option value="review">Review</option>
              <option value="refer">Refer</option><option value="re-record">Re-record</option>
            </select>
          </label>}
          <button disabled={busy}>{busy ? 'Analysing…' : 'Analyse'}</button>
          {busy && demo === false && <p className="muted" role="status">Cleaning the EEG can take a minute or more.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </form>
        <div className="card history">
          <h2>Recent cases</h2>
          {cases.length ? cases.map((c) => <button key={c.id} onClick={() => setSelected(c.id)} className={c.id === current?.id ? 'selected' : ''} aria-current={c.id === current?.id}>
              <i className={`dot ${c.status}`} />
              <span><b>{c.caseId}</b><small>{new Date(c.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
              <span className="tag">{c.status}<small>{c.acknowledgedAt ? 'Reviewed' : c.status === 'LOW' ? '' : 'Pending'}</small></span>
            </button>)
            : <p className="muted">Nothing yet.</p>}
        </div>
      </div>
      <div className="stack">{current ? <Report c={current} onAck={(name) => acknowledge(current.id, name)} /> : <div className="card muted">Upload a recording to see its report.</div>}</div>
    </main>
  );
}
