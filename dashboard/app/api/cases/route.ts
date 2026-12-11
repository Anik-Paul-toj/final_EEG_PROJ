import { listCases, readAcks, saveAck } from '../../../lib/store.ts';

export const dynamic = 'force-dynamic';
export async function GET() {
  const [cases, acks] = await Promise.all([listCases(), readAcks()]);
  return Response.json(cases.map((c) => ({ ...c, acknowledgedAt: acks[c.id]?.at, acknowledgedBy: acks[c.id]?.by })));
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return Response.json({ error: 'Cross-site request refused' }, { status: 403 });
  const { id, name } = await req.json().catch(() => ({}));
  const by = String(name ?? '').trim();
  if (!by || by.length > 60) return Response.json({ error: 'Enter your name (up to 60 characters)' }, { status: 400 });
  const found = (await listCases()).find((c) => c.id === id);
  if (!found || found.status === 'LOW') return Response.json({ error: 'No case waiting for review with that id' }, { status: 404 });
  await saveAck(found.id, `${by} (web)`);
  const ack = (await readAcks())[found.id];
  return Response.json({ acknowledgedAt: ack.at, acknowledgedBy: ack.by });
}
