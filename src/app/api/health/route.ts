import { NextResponse } from 'next/server';
import { healthCheck } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const db = await healthCheck();
  const status = db.ok ? 200 : 503;
  return NextResponse.json(
    {
      status: db.ok ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      database: db,
    },
    { status }
  );
}
