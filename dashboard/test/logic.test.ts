import test from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../lib/decide.ts';
import { demoOutput } from '../lib/model.ts';
import { sendAlerts } from '../lib/alerts.ts';

const flat = (p: number, n = 100) => Array<number>(n).fill(p);

test('decision limits', () => {
  assert.equal(decide(flat(0.2)).status, 'LOW');
  assert.equal(decide(flat(0.5)).status, 'REVIEW');
  assert.equal(decide(flat(0.8)).status, 'REFER');
  assert.equal(decide(flat(0.9, 29)).status, 'RE-RECORD');
  assert.equal(decide([]).status, 'RE-RECORD');
  assert.throws(() => decide([NaN]));
});

test('each demo scenario gives its status', () => {
  for (const s of ['low', 'review', 'refer', 're-record'])
    assert.equal(decide(demoOutput('a.set', s).windowProbs).status, s.toUpperCase());
});

test('nothing is sent unless alerts are switched on', async () => {
  delete process.env.ALERTS_LIVE;
  assert.deepEqual(await sendAlerts('CASE-001', 'LOW', true), []);
  assert.ok((await sendAlerts('CASE-001', 'REFER', true)).every((a) => a.state === 'dry-run'));
});
