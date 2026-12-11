import { COMMANDS, handle, type Acks } from '../lib/bot.ts';
import { listCases, readAcks, saveAck } from '../lib/store.ts';

const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat } = process.env;
if (!token || !chat) throw new Error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.local');

async function api(method: string, body: object) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`${method}: ${json.description}`);
  return json.result;
}

async function answer(input: string, who: string) {
  const acks = await readAcks();
  const { text, buttons, ack } = handle(input, await listCases(), acks, who);
  if (ack) await saveAck(ack, who);
  await api('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', reply_markup: buttons && { inline_keyboard: buttons } });
}

await api('setMyCommands', { commands: COMMANDS });
// skip messages sent while the bot was off, so old taps are not replayed
const old = await api('getUpdates', { offset: -1 });
let offset = old.length ? old[0].update_id + 1 : 0;
console.log('Bot is running. Press Ctrl+C to stop.');

for (;;) {
  try {
    for (const u of await api('getUpdates', { offset, timeout: 30 })) {
      offset = u.update_id + 1;
      const tap = u.callback_query;
      const msg = tap?.message ?? u.message;
      if (String(msg?.chat.id) !== chat) continue; // ignore everyone else
      if (tap) await api('answerCallbackQuery', { callback_query_id: tap.id });
      const input = tap?.data ?? msg.text;
      const from = tap?.from ?? msg.from;
      if (input) await answer(input, `${[from?.first_name, from?.last_name].filter(Boolean).join(' ') || 'Telegram user'} (Telegram)`);
    }
  } catch (err) {
    console.error((err as Error).message);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
