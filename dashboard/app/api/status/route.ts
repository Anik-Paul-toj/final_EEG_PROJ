import { isDemo } from '../../../lib/model.ts';

export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ demo: isDemo() });
}
