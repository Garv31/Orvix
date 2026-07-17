import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/api/rate-limit';
import { requireAuth } from '@/lib/api/auth';
import { createClient } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
  const limited = rateLimit(req);
  if (limited) return limited;

  const { error, session } = await requireAuth(req);
  if (error) return error;

  const supabase = createClient();
  const url = new URL(req.url);
  const tenantId = url.searchParams.get('tenant_id');
  const page = parseInt(url.searchParams.get('page') || '1');
  const pageSize = parseInt(url.searchParams.get('page_size') || '20');

  if (!tenantId) {
    return NextResponse.json(
      { error: { code: 'BAD_REQUEST', message: 'tenant_id is required.' } },
      { status: 400 }
    );
  }

  const { data, count, error: queryError } = await supabase
    .from('activity_logs')
    .select('*, profile:profiles!activity_logs_user_id_fkey(full_name, avatar_url)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (queryError) {
    return NextResponse.json(
      { error: { code: 'QUERY_FAILED', message: queryError.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({
    data: data || [],
    pagination: {
      page,
      page_size: pageSize,
      total: count || 0,
      total_pages: Math.ceil((count || 0) / pageSize),
    },
  });
}
