import { createHash, randomUUID } from 'node:crypto';
import { decide } from '../../../lib/decide.ts';
import { isDemo, ModelError, runModel } from '../../../lib/model.ts';
import { sendAlerts } from '../../../lib/alerts.ts';
import { listCases, saveCase } from '../../../lib/store.ts';
import type { Case } from '../../../lib/types.ts';

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  // stop other websites from posting to this local server and triggering alerts
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return fail('Cross-site request refused', 403);

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const caseId = String(form?.get('caseId') ?? '').trim().toUpperCase();
  if (!/^CASE-\d{3,8}$/.test(caseId)) return fail('Case ID must look like CASE-0042 (no names)');
  if (!(file instanceof File) || !file.size) return fail('Choose an EEG file');
  if (!/\.(set|edf)$/i.test(file.name)) return fail('Only .set or .edf files are accepted');
  if (file.size > 200 * 1024 * 1024) return fail('File is larger than 200 MB', 413);

  try {
    const fileHash = createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
    const existing = await listCases();
    if (existing.some((c) => c.caseId === caseId)) {
      return fail(`Case ID ${caseId} already exists. Choose a different Case ID.`, 409);
    }
    const dupFile = existing.find((c) => c.fileHash === fileHash);
    if (dupFile) {
      return fail(`Duplicate EEG file: this exact recording was already analysed as ${dupFile.caseId}.`, 409);
    }

    const demo = isDemo();
    const out = await runModel(file, String(form!.get('scenario') ?? 'auto'));
    const d = decide(out.windowProbs);
    const result: Case = {
      ...out, ...d, id: randomUUID(), caseId, fileName: file.name, fileHash, createdAt: new Date().toISOString(), demo,
      alerts: await sendAlerts(caseId, d.status, demo),
    };
    await saveCase(result);
    return Response.json(result);
  } catch (err) {
    if (err instanceof ModelError) return fail(err.message, err.status);
    console.error(err);
    return fail('Analysis failed. See the server log.', 500);
  }
}
