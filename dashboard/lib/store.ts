import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Ack, Case } from './types.ts';

// A JSON file is enough for a single-user demo. Use a database for anything more.
const file = path.join(process.cwd(), 'data', 'cases.json');
let queue: Promise<unknown> = Promise.resolve();

export async function listCases(): Promise<Case[]> {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []; throw err; }
}

export function saveCase(c: Case) {
  const next = queue.then(async () => {
    const all = [c, ...(await listCases())].slice(0, 100);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(all));
  });
  queue = next.catch(() => {});
  return next;
}

// case record id -> who acknowledged it and when
export async function readAcks(): Promise<Record<string, Ack>> {
  try {
    const raw: Record<string, Ack | string> = JSON.parse(await readFile(path.join(process.cwd(), 'data', 'acks.json'), 'utf8'));
    // entries saved before names were recorded are plain time strings
    return Object.fromEntries(Object.entries(raw).map(([id, v]) => [id, typeof v === 'string' ? { at: v } : v]));
  } catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {}; throw err; }
}

export async function saveAck(id: string, by: string) {
  const acks = await readAcks();
  if (acks[id]) return; // keep the first acknowledgement
  await mkdir(path.join(process.cwd(), 'data'), { recursive: true });
  await writeFile(path.join(process.cwd(), 'data', 'acks.json'), JSON.stringify({ ...acks, [id]: { at: new Date().toISOString(), by } }));
}
