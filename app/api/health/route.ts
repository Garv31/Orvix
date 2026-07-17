import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/api/rate-limit';

export async function GET(req: NextRequest) {
  const limited = rateLimit(req);
  if (limited) return limited;

  return NextResponse.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'orvix-api',
    version: '1.0.0',
  });
}
