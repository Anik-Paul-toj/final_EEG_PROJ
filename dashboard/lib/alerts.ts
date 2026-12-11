import nodemailer from 'nodemailer';
import type { AlertResult, Status } from './types.ts';

type Channel = AlertResult['channel'];

export function alertText(caseId: string, status: Status, demo: boolean) {
  return `${demo ? '[DEMO - made-up result] ' : ''}EEG screening alert\nCase ${caseId}: ${status}\n` +
    'Please review the report on the dashboard.\nResearch prototype, not a diagnosis.';
}

// Telegram-only styling. caseId is validated to CASE-<digits>, so it is safe inside HTML.
function telegramHtml(caseId: string, status: Status, demo: boolean) {
  const [icon, title] = { REFER: ['🔴', 'REFER TO SPECIALIST'], REVIEW: ['🟡', 'NEEDS REVIEW'], 'RE-RECORD': ['⚪', 'RE-RECORD'], LOW: ['🟢', 'LOW'] }[status];
  return `🚨 <b>EEG SCREENING ALERT</b>${demo ? '  <code>DEMO - made-up result</code>' : ''}\n━━━━━━━━━━━━━━━━\n\n` +
    `${icon} <b>${title}</b>\n🆔 Case: <code>${caseId}</code>\n\n<blockquote>Please review the report on the dashboard.</blockquote>\n` +
    '<i>Research prototype, not a diagnosis.</i>';
}

async function email(text: string, to: string) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  const port = Number(SMTP_PORT || 465);
  await nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } })
    .sendMail({ from: SMTP_USER, to, subject: 'EEG screening alert', text });
}

async function post(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, method: 'POST', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function sendAlerts(caseId: string, status: Status, demo: boolean): Promise<AlertResult[]> {
  if (status === 'LOW') return [];
  const e = process.env;
  const text = alertText(caseId, status, demo);
  // Recipients come only from server settings, never from the upload form.
  const to = status === 'RE-RECORD' ? e.TECHNICIAN_EMAIL_TO : e.ALERT_EMAIL_TO;
  const senders: [Channel, boolean, () => Promise<void>][] = [
    ['email', !!(e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS && to), () => email(text, to!)],
    ['gchat', !!e.GCHAT_WEBHOOK_URL, () => post(e.GCHAT_WEBHOOK_URL!, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })],
    ['telegram', !!(e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID), () => post(`https://api.telegram.org/bot${e.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        chat_id: e.TELEGRAM_CHAT_ID, text: telegramHtml(caseId, status, demo), parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '📄 Open case', callback_data: `/case ${caseId}` }, { text: '✅ Acknowledge', callback_data: `/ack ${caseId}` }]] },
      }),
    })],
    ['whatsapp', !!(e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_WHATSAPP_FROM && e.ALERT_WHATSAPP_TO), () =>
      post(`https://api.twilio.com/2010-04-01/Accounts/${e.TWILIO_ACCOUNT_SID}/Messages.json`, {
        headers: { Authorization: 'Basic ' + Buffer.from(`${e.TWILIO_ACCOUNT_SID}:${e.TWILIO_AUTH_TOKEN}`).toString('base64') },
        body: new URLSearchParams({ From: e.TWILIO_WHATSAPP_FROM!, To: e.ALERT_WHATSAPP_TO!, Body: text }),
      })],
  ];
  return Promise.all(senders.map(async ([channel, ready, send]): Promise<AlertResult> => {
    if (e.ALERTS_LIVE !== 'true') return { channel, state: 'dry-run', detail: 'ALERTS_LIVE is off' };
    if (!ready) return { channel, state: 'dry-run', detail: 'not configured' };
    try { await send(); return { channel, state: 'sent' }; }
    // keep provider messages out of the browser: they can contain addresses or URLs
    catch (err) { console.error(`${channel} alert failed:`, err); return { channel, state: 'failed', detail: 'see server log' }; }
  }));
}
