'use client';
import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';

const RED = '#e8590c', AMBER = '#f0a202', GREEN = '#2f9e44', BLUE = '#3b6ef5', MUTED = '#6b7785', GRID = '#edf0f4';

function Chart({ option, height, label }: { option: EChartsOption; height: number; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const last = useRef('');

  useEffect(() => {
    chart.current = echarts.init(el.current!, undefined, { renderer: 'svg' });
    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(el.current!);
    return () => { observer.disconnect(); chart.current?.dispose(); chart.current = null; last.current = ''; };
  }, []);

  useEffect(() => {
    // the page reloads cases every 5 s: redraw only when the data changed, so zoom is kept
    const key = JSON.stringify(option);
    if (key === last.current) return;
    last.current = key;
    chart.current?.setOption(option, true);
    requestAnimationFrame(() => chart.current?.resize());
  });

  return <div ref={el} style={{ height, width: '100%' }} role="img" aria-label={label} />;
}

const zoneOf = (p: number) => (p >= 0.65 ? 'Alzheimer-like' : p > 0.35 ? 'Unsure' : 'Healthy-like');
const tooltip = { confine: true, backgroundColor: '#16202a', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } };
const axisText = { color: MUTED, fontSize: 11 };

export function Timeline({ probs }: { probs: number[] }) {
  const trend = probs.map((_, i) => { const w = probs.slice(Math.max(0, i - 10), i + 11); return +(w.reduce((a, b) => a + b, 0) / w.length).toFixed(3); });
  const zone = (from: number, to: number, color: string, name: string) =>
    [{ yAxis: from, name, itemStyle: { color } }, { yAxis: to }];
  return (
    <Chart height={220} label="Score for each part of the recording" option={{
      grid: { left: 36, right: 14, top: 38, bottom: 24 },
      legend: { top: 2, left: 0, textStyle: axisText },
      toolbox: { right: 10, top: 0, itemSize: 13, feature: { dataZoom: { yAxisIndex: 'none', title: { zoom: 'Zoom', back: 'Undo zoom' } }, magicType: { type: ['line', 'bar'], title: { line: 'Line', bar: 'Bar' } }, restore: { title: 'Reset' }, saveAsImage: { title: 'Save image', name: 'eeg-score' } } },
      tooltip: { ...tooltip, trigger: 'axis', formatter: (ps) => {
        const i = (ps as { dataIndex: number }[])[0].dataIndex;
        return `Part ${i + 1} of ${probs.length} (4 seconds)<br/>Score: <b>${probs[i].toFixed(2)}</b> (${zoneOf(probs[i])})<br/>Trend: <b>${trend[i].toFixed(2)}</b> (average of nearby parts)<br/>0 = healthy-like, 1 = Alzheimer-like`;
      } },
      dataZoom: [{ type: 'inside' }],
      xAxis: { type: 'category', data: probs.map((_, i) => String(i + 1)), axisLabel: axisText, axisLine: { lineStyle: { color: GRID } }, boundaryGap: false },
      yAxis: { type: 'value', min: 0, max: 1, axisLabel: axisText, splitLine: { lineStyle: { color: GRID } } },
      series: [
        { name: 'Each part', type: 'line', data: probs.map((p) => +p.toFixed(3)), showSymbol: false, lineStyle: { width: 1, color: '#a9bdf0' }, itemStyle: { color: '#a9bdf0' },
          markArea: { silent: true, label: { position: 'insideLeft', color: MUTED, fontSize: 10 }, data: [
            zone(0.65, 1, 'rgba(232,89,12,.08)', 'Alzheimer-like') as never, zone(0.35, 0.65, 'rgba(240,162,2,.07)', 'Unsure') as never, zone(0, 0.35, 'rgba(47,158,68,.09)', 'Healthy-like') as never] } },
        { name: 'Trend', type: 'line', data: trend, showSymbol: false, smooth: true, lineStyle: { width: 3, color: BLUE }, itemStyle: { color: BLUE } },
      ],
    }} />
  );
}

export function WindowMix({ probs }: { probs: number[] }) {
  const count = (test: (p: number) => boolean) => probs.filter(test).length;
  return (
    <Chart height={150} label="Share of the recording by result" option={{
      tooltip: { ...tooltip, formatter: (p) => { const x = p as { name: string; value: number; percent: number }; const range = { 'Alzheimer-like': '0.65 or higher', Unsure: 'between 0.35 and 0.65', 'Healthy-like': '0.35 or lower' }[x.name]; return `<b>${x.name}</b>: score ${range}<br/>${x.value} parts (${x.percent}%)`; } },
      legend: { orient: 'vertical', right: 0, top: 'middle', textStyle: axisText, icon: 'circle' },
      title: { text: String(probs.length), subtext: 'parts', left: '31%', top: 'middle', textAlign: 'center', textStyle: { fontSize: 18 }, itemGap: 0 },
      series: [{ type: 'pie', radius: ['66%', '90%'], center: ['32%', '50%'], label: { show: false }, itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 6 },
        data: [
          { name: 'Alzheimer-like', value: count((p) => p >= 0.65), itemStyle: { color: RED } },
          { name: 'Unsure', value: count((p) => p > 0.35 && p < 0.65), itemStyle: { color: AMBER } },
          { name: 'Healthy-like', value: count((p) => p <= 0.35), itemStyle: { color: GREEN } },
        ] }],
    }} />
  );
}

export function BandPower({ rows }: { rows: { label: string; value: number }[] }) {
  const colors = ['#5f3dc4', '#3b6ef5', '#0c8599', '#2f9e44', '#f08c00'];
  return (
    <Chart height={220} label="Relative brain wave power" option={{
      grid: { left: 42, right: 8, top: 22, bottom: 24 },
      tooltip: { ...tooltip, formatter: (p) => { const x = p as { name: string; value: number }; const about: Record<string, string> = { Delta: '0.5–4 Hz, slow waves', Theta: '4–8 Hz, slow waves, often higher in Alzheimer’s', Alpha: '8–13 Hz, relaxed wakefulness, often lower in Alzheimer’s', Beta: '13–30 Hz, active thinking', Gamma: '30–45 Hz, fast activity' }; return `<b>${x.name}</b>: ${about[x.name] ?? ''}<br/>${x.value}% of the signal, averaged over the whole head`; } },
      xAxis: { type: 'category', data: rows.map((r) => r.label), axisLabel: axisText, axisTick: { show: false }, axisLine: { lineStyle: { color: GRID } } },
      yAxis: { type: 'value', axisLabel: { ...axisText, formatter: '{value}%' }, splitLine: { lineStyle: { color: GRID } } },
      series: [{ type: 'bar', barWidth: '56%', label: { show: true, position: 'top', fontSize: 11, color: MUTED },
        data: rows.map((r, i) => ({ value: +(r.value * 100).toFixed(1), itemStyle: { color: colors[i], borderRadius: [6, 6, 0, 0] } })) }],
    }} />
  );
}

/** positive effect pushes towards AD, negative towards healthy */

export function ScoreGauge({ score }: { score: number }) {
  return (
    <Chart height={150} label={`Alzheimer’s score ${score.toFixed(2)}`} option={{
      tooltip: { ...tooltip, formatter: () => `<b>Score ${score.toFixed(2)}</b> (${zoneOf(score)})<br/>Green: 0.35 or lower, healthy-like<br/>Amber: unsure<br/>Red: 0.65 or higher, Alzheimer-like<br/>Not the chance of having Alzheimer’s.` },
      series: [{ type: 'gauge', min: 0, max: 1, startAngle: 200, endAngle: -20, radius: '100%', center: ['50%', '62%'], splitNumber: 4,
        axisLine: { lineStyle: { width: 16, color: [[0.35, GREEN], [0.65, AMBER], [1, RED]] } },
        pointer: { width: 5, length: '62%', itemStyle: { color: '#16202a' } },
        axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false },
        title: { show: false },
        detail: { offsetCenter: [0, '34%'], fontSize: 26, fontWeight: 700, color: '#16202a', formatter: (v: number) => v.toFixed(2) },
        data: [{ value: +score.toFixed(3), name: 'Alzheimer’s score' }] }],
    }} />
  );
}

export function Histogram({ probs }: { probs: number[] }) {
  const counts = Array<number>(10).fill(0);
  probs.forEach((p) => { counts[Math.min(9, Math.floor(p * 10))] += 1; });
  return (
    <Chart height={150} label="How the part scores are spread" option={{
      grid: { left: 32, right: 6, top: 8, bottom: 22 },
      tooltip: { ...tooltip, formatter: (p) => { const x = p as { name: string; value: number }; return `Parts scoring <b>${x.name}</b><br/>${x.value} of ${probs.length} (${Math.round((x.value / Math.max(1, probs.length)) * 100)}%)`; } },
      xAxis: { type: 'category', data: counts.map((_, i) => `${(i / 10).toFixed(1)}–${((i + 1) / 10).toFixed(1)}`), axisLabel: { ...axisText, fontSize: 9 }, axisTick: { show: false }, axisLine: { lineStyle: { color: GRID } } },
      yAxis: { type: 'value', axisLabel: axisText, splitLine: { lineStyle: { color: GRID } } },
      series: [{ type: 'bar', barWidth: '78%', data: counts.map((n, i) => ({ value: n, itemStyle: { color: i < 4 ? GREEN : i < 6 ? AMBER : RED, borderRadius: [4, 4, 0, 0] } })) }],
    }} />
  );
}
