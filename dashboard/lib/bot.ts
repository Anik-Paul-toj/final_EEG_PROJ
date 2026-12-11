import type { Ack, Case, Status } from './types.ts';
import { LIMITS } from './decide.ts';

export type Acks = Record<string, Ack>; // keyed by case record id
const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export interface Reply { text: string; buttons?: { text: string; callback_data: string }[][]; ack?: string }

export const COMMANDS = [
  { command: 'menu', description: 'Main menu' },
  { command: 'latest', description: 'Most recent case' },
  { command: 'cases', description: 'Recent cases' },
  { command: 'pending', description: 'Alerts waiting for review' },
  { command: 'case', description: 'Look up a case: /case CASE-0042' },
  { command: 'ack', description: 'Acknowledge: /ack CASE-0042' },
  { command: 'stats', description: 'Counts by result' },
  { command: 'about', description: 'About this project' },
];

const ICON: Record<Status, string> = { LOW: '🟢', REVIEW: '🟡', REFER: '🔴', 'RE-RECORD': '⚪' };
const TITLE: Record<Status, string> = { LOW: 'LOW', REVIEW: 'NEEDS REVIEW', REFER: 'REFER TO SPECIALIST', 'RE-RECORD': 'RE-RECORD' };
const NEXT: Record<Status, string> = {
  LOW: 'No action needed.', REVIEW: 'The model is unsure. Check the report.',
  REFER: 'Strong AD-like pattern. Check the report.', 'RE-RECORD': 'Too little clean signal. Record again.',
};
const FOOTER = '<i>Research prototype, not a diagnosis.</i>';
const head = (title: string) => `🧠 <b>NeuroAlert</b>  ·  ${title}\n━━━━━━━━━━━━━━━━`;
const btn = (text: string, callback_data: string) => ({ text, callback_data });
const BACK = [btn('« Main menu', '/menu')];
const MENU = [
  [btn('🕐 Latest case', '/latest'), btn('📋 All cases', '/cases')],
  [btn('⏳ Pending', '/pending'), btn('📊 Statistics', '/stats')],
  [btn('ℹ️ About', '/about')],
];
const bar = (part: number, whole: number) => {
  const filled = whole ? Math.round((part / whole) * 10) : 0;
  return '▰'.repeat(filled) + '▱'.repeat(10 - filled);
};

// Only case ID, status and signal quality go to Telegram. Scores and features stay on the dashboard.
function card(c: Case, acks: Acks): Reply {
  const open = c.status !== 'LOW' && !acks[c.id];
  const kept = c.windowProbs.length;
  return {
    text: `${head('Case report')}\n\n${ICON[c.status]} <b>${TITLE[c.status]}</b>${c.demo ? '  <code>DEMO</code>' : ''}\n\n` +
      `🆔 Case: <code>${c.caseId}</code>\n` +
      `🕐 Time: ${new Date(c.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}\n` +
      `📶 Clean signal: ${bar(kept, c.totalWindows)} ${kept}/${c.totalWindows}\n` +
      `📌 Review: ${acks[c.id] ? `✅ Acknowledged${acks[c.id].by ? ` by <b>${escape(acks[c.id].by!)}</b>` : ''}` : open ? '⏳ <b>Waiting</b>' : 'Not required'}\n\n` +
      `<blockquote>${NEXT[c.status]}</blockquote>\n${FOOTER}`,
    buttons: [...(open ? [[btn('✅ Acknowledge', `/ack ${c.caseId}`)]] : []), [btn('📋 All cases', '/cases'), ...BACK]],
  };
}

function list(title: string, cases: Case[], acks: Acks): Reply {
  if (!cases.length) return { text: `${head(title)}\n\n✨ Nothing here.`, buttons: MENU };
  return {
    text: `${head(title)}\n\nShowing <b>${Math.min(8, cases.length)}</b> of <b>${cases.length}</b>. Tap a case to open it.`,
    buttons: [...cases.slice(0, 8).map((c) => [btn(`${ICON[c.status]} ${c.caseId}  ·  ${c.status}${acks[c.id] ? '  ✅' : ''}`, `/case ${c.caseId}`)]), BACK],
  };
}

/** cases are newest first. Returns what to send; `ack` asks the caller to record an acknowledgement. */
export function handle(input: string, cases: Case[], acks: Acks, who = 'Telegram user'): Reply {
  const [raw, arg = ''] = input.trim().split(/\s+/);
  const cmd = raw.split('@')[0].toLowerCase();
  const latest = [...new Map([...cases].reverse().map((c) => [c.caseId, c])).values()].reverse(); // newest per case ID
  const find = () => latest.find((c) => c.caseId === arg.toUpperCase());
  const pending = latest.filter((c) => c.status !== 'LOW' && !acks[c.id]);

  switch (cmd) {
    case '/latest': return latest[0] ? card(latest[0], acks) : { text: `${head('Latest case')}\n\n✨ No cases yet.`, buttons: MENU };
    case '/cases': return list('Recent cases', latest, acks);
    case '/pending': return list('Waiting for review', pending, acks);
    case '/case': { const c = find(); return c ? card(c, acks) : { text: '❓ Use <code>/case CASE-0042</code> with an existing case ID.', buttons: MENU }; }
    case '/ack': {
      const c = find();
      if (!c) return { text: '❓ Use <code>/ack CASE-0042</code> with an existing case ID.', buttons: MENU };
      if (c.status === 'LOW' || acks[c.id]) return card(c, acks);
      return { ...card(c, { ...acks, [c.id]: { at: new Date().toISOString(), by: who } }), ack: c.id };
    }
    case '/stats': return {
      text: `${head('Statistics')}\n\n` +
        (Object.keys(ICON) as Status[]).map((s) => {
          const n = latest.filter((c) => c.status === s).length;
          return `${ICON[s]} <b>${s}</b>: ${n}\n${bar(n, latest.length)}`;
        }).join('\n') +
        `\n\n📁 Total cases: <b>${latest.length}</b>\n⏳ Pending review: <b>${pending.length}</b>`,
      buttons: MENU,
    };
    case '/about': return {
      text: `${head('About')}\n\nUncertainty-aware EEG screening support\n<i>Group A07</i>\n\n<b>How results are decided</b>\n` +
        `🔴 REFER: score ${LIMITS.high} or more\n🟡 REVIEW: between the limits\n🟢 LOW: score ${LIMITS.low} or less\n⚪ RE-RECORD: under ${LIMITS.minWindows} clean windows\n\n${FOOTER}`,
      buttons: MENU,
    };
    default: return {
      text: `${head('Main menu')}\n\nEEG screening alerts and case tracking.\n⏳ Pending review: <b>${pending.length}</b>\n\nChoose an option below.`,
      buttons: MENU,
    };
  }
}
