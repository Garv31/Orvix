import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function requireAuth(req: NextRequest) {
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    return {
      error: NextResponse.json(
        { error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } },
        { status: 401 }
      ),
      session: null,
      user: null,
    };
  }
  return { error: null, session, user: session.user };
}

export async function requireTenant(session: any) {
  const supabase = createClient();
  const { data: memberships } = await supabase
    .from('tenant_members')
    .select('tenant_id, role, tenants!inner(id, name, slug, plan)')
    .eq('user_id', session.user.id);

  if (!memberships || memberships.length === 0) {
    return { error: NextResponse.json(
      { error: { code: 'NO_TENANT', message: 'No organization found.' } },
      { status: 403 }
    ), memberships: null };
  }

  return { error: null, memberships };
}

export async function requireAdmin(tenantId: string, userId: string) {
  const supabase = createClient();
  const { data } = await supabase
    .from('tenant_members')
    .select('role')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();

  if (!data || data.role !== 'admin') {
    return NextResponse.json(
      { error: { code: 'FORBIDDEN', message: 'Admin access required.' } },
      { status: 403 }
    );
  }
  return null;
}
