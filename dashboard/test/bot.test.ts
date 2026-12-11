import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../lib/bot.ts';
import type { Case } from '../lib/types.ts';

const c = { id: 'a', caseId: 'CASE-0042', status: 'REFER', score: 0.81, windowProbs: [0.8], totalWindows: 299, createdAt: new Date().toISOString(), demo: true } as Case;

test('acknowledging clears the pending case', () => {
  assert.match(JSON.stringify(handle('/pending', [c], {})), /CASE-0042/);
  assert.equal(handle('/ack case-0042', [c], {}).ack, 'a');
  assert.match(handle('/pending', [c], { a: { at: 'x' } }).text, /Nothing here/);
});

test('scores are not sent to Telegram, and bad input is handled', () => {
  assert.doesNotMatch(handle('/case CASE-0042', [c], {}).text, /0\.8/);
  assert.match(handle('/case nope', [c], {}).text, /Use/);
  assert.match(handle('hello', [], {}).text, /NeuroAlert/);
});

test('the reviewer name is shown and escaped', () => {
  assert.match(handle('/ack CASE-0042', [c], {}, 'A <b>').text, /A &lt;b&gt;/);
});
