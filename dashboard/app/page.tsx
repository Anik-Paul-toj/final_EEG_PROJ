'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import type { Case, Status } from '../lib/types.ts';
import { BandPower, Histogram, ScoreGauge, Timeline, WindowMix } from './charts.tsx';

const LABEL: Record<Status, string> = {
  LOW: 'Low concern · pattern looks healthy',
  REVIEW: 'Please review · result is uncertain',
  REFER: 'Consider specialist referral · Alzheimer’s-like pattern',
  'RE-RECORD': 'Please record again · signal too noisy',
};

const IMPRESSION: Record<Status, string> = {
  LOW: 'Most of this recording resembles EEG from people without Alzheimer’s disease.',
  REVIEW: 'The recording does not point clearly either way. Please use your clinical judgement.',
  REFER: 'Much of this recording resembles EEG from people with Alzheimer’s disease.',
  'RE-RECORD': 'There was not enough clear signal to give a result.',
};

const SHORT: Record<Status, string> = { LOW: 'Low concern', REVIEW: 'Please review', REFER: 'Refer', 'RE-RECORD': 'Record again' };

const ELECTRODES: Record<string, [number, number]> = {
  Fp1:[80,28], Fp2:[120,28], F7:[42,60], F3:[70,64], Fz:[100,62], F4:[130,64], F8:[158,60],
  T3:[28,100], C3:[64,100], Cz:[100,100], C4:[136,100], T4:[172,100],
  T5:[42,140], P3:[70,136], Pz:[100,138], P4:[130,136], T6:[158,140], O1:[80,172], O2:[120,172],
};

const FEATURE: Record<string, string> = {
  delta: 'Delta power', theta: 'Theta power', alpha: 'Alpha power', beta: 'Beta power', gamma: 'Gamma power',
  theta_alpha: 'Theta/alpha ratio', spec_entropy: 'Spectral entropy', mobility: 'Hjorth mobility', complexity: 'Hjorth complexity',
  coh_delta: 'Delta connectivity', coh_theta: 'Theta connectivity', coh_alpha: 'Alpha connectivity', coh_beta: 'Beta connectivity', coh_gamma: 'Gamma connectivity',
};
const BAND_HZ: Record<string, string> = { delta: '0.5–4', theta: '4–8', alpha: '8–13', beta: '13–30', gamma: '30–45' };

const REGION: Record<string, string> = { Fp: 'Front of forehead', F: 'Frontal', C: 'Central', P: 'Parietal', O: 'Occipital (back)', T: 'Temporal (side)' };
const where = (name: string) => {
  const region = REGION[name.startsWith('Fp') ? 'Fp' : name[0]];
  const n = name.slice(-1);
  return `${region}, ${n === 'z' ? 'midline' : Number(n) % 2 ? 'left side' : 'right side'}`;
};

function Icon({ name }: { name: string }) {
  const p = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (name) {
    case 'brain': return <svg {...p} width={22} height={22}><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.54Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.54Z"/></svg>;
    case 'pulse': return <svg {...p}><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>;
    case 'clock': return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
    case 'gauge': return <svg {...p}><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>;
    case 'bars': return <svg {...p}><path d="M3 3v18h18"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16v-7"/></svg>;
    case 'pie': return <svg {...p}><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10Z"/></svg>;
    case 'layers': return <svg {...p}><path d="m12 2 9 4.5-9 4.5-9-4.5L12 2Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 17.5 9 4.5 9-4.5"/></svg>;
    case 'head': return <svg {...p}><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><circle cx="12" cy="15" r="1"/></svg>;
    default: return <svg {...p}><circle cx="12" cy="12" r="9"/></svg>;
  }
}

function ScalpMap({ c }: { c: Case }) {
  const [view, setView] = useState('drivers');
  const [hover, setHover] = useState<string | null>(null);
  const band = view === 'drivers' ? undefined : c.bandsByChannel?.[view];
  const values = band ? Object.values(band) : [];
  const min = Math.min(...values), max = Math.max(...values);
  const effects: Record<string, number> = {};
  c.drivers?.forEach((d) => d.channel.split('-').forEach((ch, _, all) => { effects[ch] = (effects[ch] ?? 0) + d.effect / all.length; }));
  const marked = new Set(c.features.flatMap((f) => f.channels));

  const colour = (name: string) => {
    if (band) return `hsl(200 75% ${92 - ((band[name] - min) / (max - min || 1)) * 55}%)`;
    if (effects[name]) return effects[name] > 0 ? '#d9480f' : '#2b8a3e';
    return marked.has(name) ? '#d9480f' : '#fff';
  };
  return (
    <>
      {c.bandsByChannel && (
        <select value={view} onChange={(e) => setView(e.target.value)} aria-label="Map view">
          <option value="drivers">Sensors that influenced the result</option>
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
          const own = c.drivers?.filter((d) => d.channel.split('-').includes(hover)) ?? [];
          return (
            <div className="tip" style={{ top: `${((y + 20) / 208) * 100}%`, left: x > 100 ? 'auto' : 0, right: x > 100 ? 0 : 'auto' }}>
              <b>{hover}</b> · {where(hover)}
              {c.bandsByChannel && Object.entries(c.bandsByChannel).map(([b, by]) => (
                <div key={b} className={b === view ? 'on' : ''}>{FEATURE[b]} ({BAND_HZ[b]} Hz): {(by[hover] * 100).toFixed(1)}%</div>
              ))}
              {own.map((d) => <div key={d.feature + d.channel}>{finding(d)}: points towards {d.effect > 0 ? 'Alzheimer’s' : 'healthy'}.</div>)}
              {!own.length && c.drivers && <div>Did not strongly influence the result.</div>}
              {!c.bandsByChannel && <div>No measurements saved for this case.</div>}
              {c.repairedChannels.includes(hover) && <div>Poor signal here: estimated from neighbouring sensors.</div>}
            </div>
          );
        })()}
      </div>
      <p className="muted">{band ? 'Darker = more power at that electrode.' : 'Orange: pushed the result towards Alzheimer’s. Green: towards healthy. White: little influence.'} Dashed ring: corrected sensor. Point at a sensor for details.</p>
    </>
  );
}

// plain-language wording of the model output, for clinicians
type Rule = NonNullable<Case['rules']>[number];
type Driver = NonNullable<Case['drivers']>[number];
const AREA: Record<string, string> = { Fp: 'forehead', F: 'frontal', C: 'central', P: 'parietal', O: 'occipital', T: 'temporal' };
const areaOf = (ch: string) => AREA[ch.startsWith('Fp') ? 'Fp' : ch[0]] ?? ch;
const listed = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] ?? '');
const MEASURE: Record<string, string> = {
  delta: 'Very slow (delta) activity', theta: 'Slow (theta) activity', alpha: 'Relaxed-wakefulness (alpha) rhythm',
  beta: 'Fast (beta) activity', gamma: 'Very fast (gamma) activity', theta_alpha: 'Slowing (theta compared with alpha)',
  spec_entropy: 'Mix of different wave speeds', mobility: 'Average signal speed', complexity: 'Signal irregularity',
};

function patternOf(r: Rule) {
  const count = (level: string) => r.conditions.filter((x) => x.level === level).length;
  const level = count('high') > r.conditions.length / 2 ? 'high' : count('low') > r.conditions.length / 2 ? 'low' : 'medium';
  const areas = listed([...new Set(r.conditions.map((x) => areaOf(x.channel)))]);
  const onlySlowing = r.conditions.every((x) => x.feature === 'theta_alpha');
  const name = { high: 'Marked slowing', medium: 'Intermediate', low: 'Little slowing' }[level];
  const meaning = {
    high: 'Slow waves are strong compared with the normal resting rhythm. This is often seen in Alzheimer’s disease.',
    medium: 'The balance of slow waves and resting rhythm is in between. This pattern does not point clearly either way.',
    low: 'The normal resting rhythm is well preserved. This is typical of healthy recordings.',
  }[level];
  return { name: onlySlowing ? `${name} pattern` : 'Mixed pattern', meaning: onlySlowing ? meaning : 'Based on several features of the recording.', areas };
}

function finding(d: Driver) {
  const higher = d.z > 0 ? 'higher' : 'lower';
  const [a, b] = d.channel.split('-');
  if (b) {
    const band = d.feature.replace('coh_', '');
    return `Communication between ${where(a).toLowerCase()} (${a}) and ${where(b).toLowerCase()} (${b}) in the ${band} range was ${d.z > 0 ? 'stronger' : 'weaker'} than average`;
  }
  return `${MEASURE[d.feature] ?? d.feature} at ${where(a).toLowerCase()} (${a}) was ${higher} than average`;
}

function ModelDetails({ c }: { c: Case }) {
  const bands = c.bandsByChannel && Object.entries(c.bandsByChannel).map(([b, by]) => ({
    label: FEATURE[b].replace(' power', ''), value: Object.values(by).reduce((a, x) => a + x, 0) / Object.values(by).length,
  }));
  return (
    <>
      {c.rules && (() => {
        const ranked = c.rules.map((r) => ({ ...patternOf(r), share: r.firing })).sort((a, b) => b.share - a.share);
        return (
          <div className="card">
            <h2><Icon name="layers" /> Brain-wave pattern</h2>
            <p>This recording most resembles the <b>{ranked[0].name.toLowerCase()}</b> ({(ranked[0].share * 100).toFixed(0)}% match).</p>
            {ranked.filter((r) => r.share >= 0.05).map((r) => (
              <p key={r.name + r.share}>
                <b>{r.name}: {(r.share * 100).toFixed(0)}%</b><br />
                <span className="muted">{r.meaning}</span>
              </p>
            ))}
            <p className="muted">Looked at over the {ranked[0].areas} areas. The overall result also considers other features of the recording, so read both together.</p>
          </div>
        );
      })()}
      <div className="card">
        <h2><Icon name="layers" /> Main findings behind the score</h2>
        {c.drivers?.length ? (
          <>
            <ul>
              {c.drivers.slice(0, 5).map((d) => (
                <li key={d.feature + d.channel}>{finding(d)}. <b>{d.effect > 0 ? 'Points towards Alzheimer’s.' : 'Points towards healthy.'}</b></li>
              ))}
            </ul>
            <p className="muted">The five features that influenced this result most, compared with a typical recording. They are not proof of a cause.</p>
          </>
        ) : c.features.length ? <ul>{c.features.map((f) => <li key={f.name}>{f.name} {f.direction} than controls ({f.channels.join(', ')})</li>)}</ul>
          : <p className="muted">{c.status === 'RE-RECORD' ? 'Not enough clean signal to analyse. Record the EEG again.' : 'Not available for this older case. Upload the recording again to see it.'}</p>}
      </div>
      <div className="card">
        <h2><Icon name="pulse" /> Brain wave mix</h2><p className="what">How much of the signal is slow (delta, theta) or faster (alpha, beta, gamma) waves, averaged over the head.</p>
        {bands ? (
          <>
            <BandPower rows={bands} />
          </>
        ) : <p className="muted">Not available for this case.</p>}
      </div>
    </>
  );
}

const review = (c: Case) => (c.status === 'LOW' ? 'Not required' : c.acknowledgedAt ? `Acknowledged by ${c.acknowledgedBy ?? 'unknown'}` : 'Waiting for review');

function Report({ c, onAck }: { c: Case; onAck: (name: string) => void }) {
  const [kpiTip, setKpiTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const unusable = c.status === 'RE-RECORD';
  const stats = [
    ['Alzheimer’s score', unusable ? '—' : c.score.toFixed(2), '0 means healthy-like, 1 means Alzheimer’s-like. It is not the chance of having the disease.'],
    ['Consistency', unusable ? '—' : `${Math.round(c.agreement * 100)}%`, 'How much of the recording agrees with the overall result. Higher is more reliable.'],
    ['Usable recording', `${c.windowProbs.length}/${c.totalWindows}`, 'Number of 4-second parts clear enough to read. Parts with movement or noise are left out.'],
    ['Sensors corrected', String(c.repairedChannels.length), c.repairedChannels.length ? `Poor signal, estimated from neighbouring sensors: ${c.repairedChannels.join(', ')}` : 'All 19 sensors recorded well.'],
  ];
  const badgeIcon = c.status === 'LOW' ? '✓' : c.status === 'REFER' ? '!' : c.status === 'REVIEW' ? '?' : '↺';
  return (
    <>
      <div className="summary-row">
        <div className={`banner ${c.status}`}>
          <div className="banner-left">
            <div className="status-badge">{badgeIcon}</div>
            <div>
              <div className="status-title">{LABEL[c.status]}</div>
              <div className="impression">{IMPRESSION[c.status]}</div>
              <div className="muted">{c.caseId}{c.demo && ' · DEMO'} · {c.fileName} · {new Date(c.createdAt).toLocaleString()}</div>
              <div className="muted">Screening aid only, not a diagnosis. This is a research version that has not been clinically validated.</div>
            </div>
          </div>
          <div className="review-box">
            {c.status === 'LOW' || c.acknowledgedAt ? (
              <span className="review-pill">{review(c)}</span>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); onAck(String(new FormData(e.currentTarget).get('name'))); }}>
                <input name="name" placeholder="Clinician name" aria-label="Your name" maxLength={60} required />
                <button>Acknowledge</button>
              </form>
            )}
          </div>
        </div>
        {stats.map(([k, v, help]) => (
          <div
            key={k}
            className="kpi"
            tabIndex={0}
            onMouseMove={(e) => setKpiTip({ text: help, x: Math.min(e.clientX + 14, window.innerWidth - 275), y: e.clientY + 14 })}
            onMouseLeave={() => setKpiTip(null)}
            onFocus={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setKpiTip({ text: help, x: Math.min(r.left, window.innerWidth - 275), y: r.bottom + 8 });
            }}
            onBlur={() => setKpiTip(null)}
          >
            <div className="kpi-label">{k} ⓘ</div>
            <div className="kpi-val">{v}</div>
          </div>
        ))}
        {kpiTip && (
          <div className="stat-tip" role="tooltip" style={{ left: kpiTip.x, top: kpiTip.y }}>
            {kpiTip.text}
          </div>
        )}
      </div>

      <div className="overview">
        {!unusable && <div className="card"><h2><Icon name="gauge" /> Overall result</h2><p className="what">How Alzheimer’s-like this EEG looks, from 0 (healthy-like) to 1 (Alzheimer’s-like). It is not the chance of having the disease.</p><ScoreGauge score={c.score} /></div>}
        {!unusable && <div className="card"><h2><Icon name="bars" /> How consistent is it?</h2><p className="what">The EEG is cut into 4-second parts, each scored separately. Bars bunched at one end mean the parts agree.</p><Histogram probs={c.windowProbs} /></div>}
        {!unusable && <div className="card"><h2><Icon name="pie" /> Share of the recording</h2><p className="what">How many of the 4-second parts looked Alzheimer’s-like, unsure or healthy-like.</p><WindowMix probs={c.windowProbs} /></div>}
      </div>

      <div className="card"><h2><Icon name="pulse" /> Result through the recording</h2><p className="what">The score of each 4-second part from start to end. The dark line shows the general trend.</p><Timeline probs={c.windowProbs} /></div>

      <div className="details">
        <div className="card"><h2><Icon name="head" /> Which parts of the head mattered</h2><p className="what">A view of the head from above, nose at the top. Each circle is one EEG sensor.</p><ScalpMap key={c.id} c={c} /></div>
        <ModelDetails c={c} />
      </div>
    </>
  );
}

const LOAD_ERROR = 'Could not load cases';

const STANDARD_19 = ['Fp1','Fp2','F3','F4','C3','C4','P3','P4','O1','O2','F7','F8','T3','T4','T5','T6','Fz','Cz','Pz'];
const ALIAS_MAP: Record<string, string> = { T7: 'T3', T8: 'T4', P7: 'T5', P8: 'T6' };

interface FilePreview {
  name: string;
  sizeMB: string;
  ext: string;
  modified: string;
  durationSec?: number;
  channels?: string[];
  missingChannels?: string[];
  sfreq?: number;
  traces?: { label: string; points: number[] }[];
}

async function inspectEegFile(file: File): Promise<FilePreview> {
  const ext = file.name.split('.').pop()?.toUpperCase() ?? 'EEG';
  const base: FilePreview = {
    name: file.name,
    sizeMB: (file.size / (1024 * 1024)).toFixed(2),
    ext,
    modified: new Date(file.lastModified).toLocaleString(),
  };
  if (ext === 'EDF' && file.size >= 256) {
    try {
      const hdr = await file.slice(0, 256).text();
      const hdrBytes = parseInt(hdr.slice(184, 192).trim(), 10) || (256 + 512 * 256);
      const numRecords = parseInt(hdr.slice(236, 244).trim(), 10);
      const recordDur = parseFloat(hdr.slice(244, 252).trim());
      const ns = parseInt(hdr.slice(252, 256).trim(), 10);
      if (Number.isFinite(ns) && ns > 0 && ns <= 512 && file.size >= 256 + ns * 256) {
        const sigHdr = await file.slice(256, 256 + ns * 256).text();
        const channels = Array.from({ length: ns }, (_, i) => sigHdr.slice(i * 16, (i + 1) * 16).trim()).filter(Boolean);
        const norm = new Set(channels.map((c) => {
          const k = c.toLowerCase().replace(/^eeg\s+/, '').split('-')[0].trim().toUpperCase();
          return ALIAS_MAP[k] ?? STANDARD_19.find((s) => s.toUpperCase() === k) ?? k;
        }));
        const missingChannels = STANDARD_19.filter((c) => !norm.has(c));
        const nSamplesOffset = ns * (16 + 80 + 8 + 8 + 8 + 8 + 8 + 80);
        const samplesPerRec = Array.from({ length: ns }, (_, i) =>
          parseInt(sigHdr.slice(nSamplesOffset + i * 8, nSamplesOffset + (i + 1) * 8).trim(), 10)
        );
        const s0 = samplesPerRec[0];
        const sfreq = Number.isFinite(s0) && Number.isFinite(recordDur) && recordDur > 0 ? Math.round(s0 / recordDur) : undefined;
        const durationSec = Number.isFinite(numRecords) && Number.isFinite(recordDur) ? Math.round(numRecords * recordDur) : undefined;

        // Read first data record for a quick waveform preview of up to 6 channels
        let traces: { label: string; points: number[] }[] | undefined;
        const recBytes = samplesPerRec.reduce((a, b) => a + (Number.isFinite(b) ? b * 2 : 0), 0);
        if (recBytes > 0 && file.size >= hdrBytes + recBytes) {
          const buf = await file.slice(hdrBytes, hdrBytes + recBytes).arrayBuffer();
          const view = new DataView(buf);
          let byteOff = 0;
          traces = [];
          for (let i = 0; i < ns; i++) {
            const n = samplesPerRec[i] || 0;
            if (i < 6 && n > 1) {
              const step = Math.max(1, Math.floor(n / 120));
              const rawPts: number[] = [];
              for (let j = 0; j < n; j += step) rawPts.push(view.getInt16(byteOff + j * 2, true));
              const min = Math.min(...rawPts), max = Math.max(...rawPts);
              const span = max - min || 1;
              traces.push({ label: channels[i], points: rawPts.map((v) => ((v - min) / span) * 2 - 1) });
            }
            byteOff += n * 2;
          }
        }
        return { ...base, channels, missingChannels, sfreq, durationSec, traces };
      }
    } catch { /* fall back to basic file metadata */ }
  }
  return base;
}

export default function Page() {
  const [cases, setCases] = useState<Case[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | Status>('ALL');
  const [tab, setTab] = useState<'dashboard' | 'upload' | 'cases'>('dashboard');
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const filteredCases = statusFilter === 'ALL' ? cases : cases.filter((c) => c.status === statusFilter);
  const current = filteredCases.find((c) => c.id === selected) ?? filteredCases[0] ?? null;

  // move between saved cases with the arrow keys or a sideways swipe
  const step = (by: number) => {
    const next = filteredCases[filteredCases.findIndex((c) => c.id === current?.id) + by];
    if (!next) return;
    setSelected(next.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const swipe = useRef<[number, number] | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const busy = e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable]');
      if (busy || e.altKey || e.ctrlKey || e.metaKey || tab !== 'dashboard') return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demo, setDemo] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [caseIdInput, setCaseIdInput] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const normalizedCaseId = caseIdInput.trim().toUpperCase();
  const duplicateCaseId = normalizedCaseId ? cases.find((c) => c.caseId === normalizedCaseId) : undefined;
  const duplicateFileName = fileName ? cases.find((c) => c.fileName.toLowerCase() === fileName.toLowerCase()) : undefined;

  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then((s) => setDemo(s.demo)).catch(() => {});
  }, []);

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
      setCases((all) => [body, ...all.filter((c) => c.id !== body.id)]);
      setSelected(body.id);
      setCaseIdInput('');
      setFileName('');
      setPreview(null);
      if (fileRef.current) fileRef.current.value = '';
      setTab('dashboard');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <Icon name="brain" />
          <div>
            <div className="brand-title">Alzheimer’s EEG Screening</div>
            <div className="brand-sub">Decision support for clinicians</div>
          </div>
        </div>
        <nav className="nav">
          <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}><Icon name="gauge" /> Dashboard</button>
          <button className={tab === 'upload' ? 'active' : ''} onClick={() => setTab('upload')}><Icon name="pulse" /> New Recording</button>
          <button className={tab === 'cases' ? 'active' : ''} onClick={() => setTab('cases')}><Icon name="clock" /> Cases ({cases.length})</button>
        </nav>
        <div className="rail-foot">{demo ? 'Demo mode: results are made up' : 'For research use'}</div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div>
            <h1>Alzheimer’s EEG Screening</h1>
            <div className="topbar-sub">Decision support for clinicians</div>
          </div>
          <div className="topbar-actions">
            {filteredCases.length > 1 && tab === 'dashboard' && <span className="key-hint">← → or swipe to change case</span>}
            <div className="topbar-filter">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | Status)}
              >
                <option value="ALL">All results ({cases.length})</option>
                <option value="LOW">{SHORT['LOW']}</option>
                <option value="REVIEW">{SHORT['REVIEW']}</option>
                <option value="REFER">{SHORT['REFER']}</option>
                <option value="RE-RECORD">{SHORT['RE-RECORD']}</option>
              </select>
              <select
                aria-label="Select case"
                value={current?.id ?? ''}
                onChange={(e) => { setSelected(e.target.value); setTab('dashboard'); }}
                disabled={!filteredCases.length}
              >
                {filteredCases.length ? filteredCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.caseId} · {SHORT[c.status]} · {new Date(c.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </option>
                )) : <option value="">No matching cases</option>}
              </select>
            </div>
          </div>
        </header>

        <div className="content">
          <div
            className="stack"
            onTouchStart={(e) => { swipe.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }}
            onTouchEnd={(e) => {
              if (!swipe.current || tab !== 'dashboard') return;
              const dx = e.changedTouches[0].clientX - swipe.current[0], dy = e.changedTouches[0].clientY - swipe.current[1];
              if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
              swipe.current = null;
            }}
          >
            {tab === 'upload' ? (
              <form className={preview ? 'upload-split' : ''} onSubmit={submit}>
                <div className={`card${preview ? '' : ' upload-card-full'}`}>
                  <h2><Icon name="pulse" /> New recording</h2>
                  <p className="muted">19-channel, eyes-closed EEG</p>
                  <label>Case ID<input name="caseId" placeholder="CASE-0042" value={caseIdInput} onChange={(e) => setCaseIdInput(e.target.value)} required /></label>
                  {duplicateCaseId && <p className="error" role="alert">Case ID {duplicateCaseId.caseId} already exists.</p>}
                  <label
                    className={`drop${dragging ? ' dragging' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={async (e) => {
                      e.preventDefault(); setDragging(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f && fileRef.current) {
                        const dt = new DataTransfer(); dt.items.add(f);
                        fileRef.current.files = dt.files;
                        setFileName(f.name);
                        setPreview(await inspectEegFile(f));
                      }
                    }}
                  >
                    EEG file
                    <small>{fileName ? `Selected: ${fileName}` : 'Drag & drop .set or .edf here, or click to browse (up to 200 MB)'}</small>
                    <input
                      ref={fileRef}
                      name="file"
                      type="file"
                      accept=".set,.edf"
                      required
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        setFileName(f?.name ?? '');
                        setPreview(f ? await inspectEegFile(f) : null);
                      }}
                    />
                  </label>
                  {demo && <label>Demo scenario
                    <select name="scenario" defaultValue="auto">
                      <option value="auto">Auto</option><option value="low">Low</option><option value="review">Review</option>
                      <option value="refer">Refer</option><option value="re-record">Re-record</option>
                    </select>
                  </label>}
                  {duplicateFileName && (
                    <p className="error" role="alert">A file named “{duplicateFileName.fileName}” was already uploaded as {duplicateFileName.caseId}.</p>
                  )}
                  {!preview && <button className="primary" disabled={busy || Boolean(duplicateCaseId)}>{busy ? 'Analysing…' : '▶ Analyse'}</button>}
                  {busy && demo === false && <p className="muted" role="status">Cleaning the EEG can take a minute or more.</p>}
                  {error && <p className="error" role="alert">{error}</p>}
                </div>

                {preview && (
                  <div className="card">
                    <h2><Icon name="layers" /> Uploaded File Preview</h2>
                    <p className="muted">Verify the EEG recording metadata before running analysis.</p>
                    <div className="preview-grid">
                      <div className="preview-stat"><span>File Name</span><b>{preview.name}</b></div>
                      <div className="preview-stat"><span>Format</span><b>{preview.ext}</b></div>
                      <div className="preview-stat"><span>File Size</span><b>{preview.sizeMB} MB</b></div>
                      {preview.durationSec !== undefined && <div className="preview-stat"><span>Duration</span><b>{preview.durationSec} s</b></div>}
                      {preview.sfreq !== undefined && <div className="preview-stat"><span>Sampling Rate</span><b>{preview.sfreq} Hz</b></div>}
                      {preview.channels && <div className="preview-stat"><span>Channels</span><b>{preview.channels.length}</b></div>}
                    </div>
                    {preview.channels && (
                      <>
                        <div className="preflight">
                          <span className={`pf-pill${preview.missingChannels?.length ? ' warn' : ''}`}>
                            {preview.missingChannels?.length ? `Missing ${preview.missingChannels.length} standard channel(s)` : '✓ All 19 standard 10–20 channels present'}
                          </span>
                          {preview.sfreq !== undefined && (
                            <span className={`pf-pill${preview.sfreq < 100 ? ' warn' : ''}`}>
                              {preview.sfreq >= 100 ? `✓ Sampling rate OK (${preview.sfreq} Hz)` : `Low sampling rate (${preview.sfreq} Hz < 100 Hz)`}
                            </span>
                          )}
                          {preview.durationSec !== undefined && (
                            <span className={`pf-pill${preview.durationSec < 60 ? ' warn' : ''}`}>
                              {preview.durationSec >= 60 ? `✓ Duration OK (${preview.durationSec} s)` : `Too short (${preview.durationSec} s < 60 s)`}
                            </span>
                          )}
                        </div>
                        <div className="muted">Detected channels ({preview.channels.length}):</div>
                        <div className="ch-list">
                          {preview.channels.map((ch) => <span key={ch} className="ch-chip ok">{ch}</span>)}
                          {preview.missingChannels?.map((ch) => <span key={ch} className="ch-chip miss">Missing: {ch}</span>)}
                        </div>
                      </>
                    )}
                    {preview.traces && preview.traces.length > 0 && (
                      <div className="trace-box">
                        <div className="muted" style={{ marginBottom: 4 }}>Raw Signal Preview (first record, {preview.traces.length} channels)</div>
                        <svg className="trace-svg" viewBox={`0 0 600 ${preview.traces.length * 28}`} preserveAspectRatio="none" role="img" aria-label="EEG signal preview">
                          {preview.traces.map((tr, idx) => {
                            const mid = idx * 28 + 14;
                            const d = tr.points.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(44 + (i / (tr.points.length - 1)) * 550).toFixed(1)} ${(mid - v * 10).toFixed(1)}`).join(' ');
                            return (
                              <g key={tr.label}>
                                <text x="4" y={mid + 3} fontSize="10" fill="#607080" fontWeight="600">{tr.label}</text>
                                <path d={d} fill="none" stroke="#0f6b7d" strokeWidth="1.25" />
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    )}
                    {duplicateFileName && (
                      <p className="error" role="alert">Warning: a file named “{duplicateFileName.fileName}” was already analysed under {duplicateFileName.caseId}.</p>
                    )}
                    <button className="primary" disabled={busy || Boolean(duplicateCaseId)}>{busy ? 'Analysing…' : '▶ Analyse'}</button>
                  </div>
                )}
              </form>
            ) : tab === 'cases' ? (
              <div className="card">
                <h2><Icon name="clock" /> All Screened Cases ({cases.length})</h2>
                <div className="history-list">
                  {cases.length ? cases.map((c) => (
                    <button key={c.id} onClick={() => { setSelected(c.id); setTab('dashboard'); }} className={c.id === current?.id ? 'selected' : ''}>
                      <i className={`dot ${c.status}`} />
                      <span><b>{c.caseId}</b><small>{c.fileName} · {new Date(c.createdAt).toLocaleString()}</small></span>
                      <span className="tag">
                        {c.status === 'LOW' ? <span className="pill-low">{SHORT.LOW}</span> : <>{SHORT[c.status]}<small>{c.acknowledgedAt ? 'Reviewed' : 'Pending'}</small></>}
                      </span>
                    </button>
                  )) : <p className="muted">Nothing yet.</p>}
                </div>
              </div>
            ) : current ? (
              <Report key={current.id} c={current} onAck={(name) => acknowledge(current.id, name)} />
            ) : (
              <div className="card muted">Upload a recording to see its report.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
