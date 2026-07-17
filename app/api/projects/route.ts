import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/api/rate-limit';
import { requireAuth } from '@/lib/api/auth';
import { createClient } from '@/lib/supabase/server';
import { z } from 'zod';

const projectSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  status: z.enum(['active', 'archived', 'on_hold']).optional(),
});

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
  const search = url.searchParams.get('search') || '';
  const status = url.searchParams.get('status') || '';

  if (!tenantId) {
    return NextResponse.json(
      { error: { code: 'BAD_REQUEST', message: 'tenant_id is required.' } },
      { status: 400 }
    );
  }

  let query = supabase
    .from('projects')
    .select('*', { count: 'exact' })
    .eq('tenant_id', tenantId);

  if (search) query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
  if (status) query = query.eq('status', status);

  query = query.order('created_at', { ascending: false }).range(
    (page - 1) * pageSize,
    page * pageSize - 1
  );

  const { data, count, error: queryError } = await query;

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

export async function POST(req: NextRequest) {
  const limited = rateLimit(req);
  if (limited) return limited;

  const { error, session } = await requireAuth(req);
  if (error) return error;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: 'BAD_REQUEST', message: 'Invalid JSON body.' } },
      { status: 400 }
    );
  }

  const validation = projectSchema.safeParse(body);
  if (!validation.success) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: validation.error.issues[0].message } },
      { status: 422 }
    );
  }

  const supabase = createClient();
  const { data, error: insertError } = await supabase
    .from('projects')
    .insert({
      ...validation.data,
      tenant_id: body.tenant_id,
      created_by: session!.user.id,
    })
    .select()
    .single();

  if (insertError) {
    return NextResponse.json(
      { error: { code: 'INSERT_FAILED', message: insertError.message } },
      { status: 500 }
    );
  }

  await supabase.from('activity_logs').insert({
    tenant_id: body.tenant_id,
    user_id: session!.user.id,
    action: 'project.created',
    entity_type: 'project',
    entity_id: data.id,
    metadata: { name: validation.data.name },
  });

  return NextResponse.json({ data }, { status: 201 });
}
