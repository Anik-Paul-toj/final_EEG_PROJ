import { sendAlerts } from '../lib/alerts.ts';

// Sends a clearly marked demo alert to the channels set up in .env.local
console.table(await sendAlerts('CASE-000', 'REVIEW', true));
