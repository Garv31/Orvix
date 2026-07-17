'use client';

import * as React from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import type { Profile, Tenant, TenantMember } from '@/lib/types';

type AuthContextValue = {
  user: User | null;
  profile: Profile | null;
  session: Session | null;
  tenants: Tenant[];
  activeTenant: Tenant | null;
  activeMember: TenantMember | null;
  loading: boolean;
  setActiveTenant: (tenant: Tenant) => void;
  refreshTenants: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEY = 'orvix-active-tenant';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const [user, setUser] = React.useState<User | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [session, setSession] = React.useState<Session | null>(null);
  const [tenants, setTenants] = React.useState<Tenant[]>([]);
  const [activeTenant, setActiveTenantState] = React.useState<Tenant | null>(null);
  const [activeMember, setActiveMember] = React.useState<TenantMember | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadProfile = React.useCallback(async (userId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    return data as Profile | null;
  }, [supabase]);

  const loadTenants = React.useCallback(async (userId: string) => {
    const { data: memberships } = await supabase
      .from('tenant_members')
      .select('tenant_id, role, joined_at, tenants!inner(id, name, slug, plan, stripe_customer_id, created_at)')
      .eq('user_id', userId);

    if (!memberships || memberships.length === 0) return { tenants: [], members: [] as TenantMember[] };

    const tenantList: Tenant[] = memberships.map((m: any) => m.tenants);
    const memberList: TenantMember[] = memberships.map((m: any) => ({
      id: m.tenant_id,
      tenant_id: m.tenant_id,
      user_id: userId,
      role: m.role,
      joined_at: m.joined_at,
    }));

    return { tenants: tenantList, members: memberList };
  }, [supabase]);

  const refreshTenants = React.useCallback(async () => {
    if (!user) return;
    const { tenants: tenantList, members } = await loadTenants(user.id);
    setTenants(tenantList);
    if (tenantList.length > 0) {
      const storedId = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      const stored = tenantList.find((t) => t.id === storedId);
      const target = stored || tenantList[0];
      setActiveTenantState(target);
      const member = members.find((m) => m.tenant_id === target.id) || null;
      setActiveMember(member);
    } else {
      setActiveTenantState(null);
      setActiveMember(null);
    }
  }, [user, loadTenants]);

  const setActiveTenant = React.useCallback((tenant: Tenant) => {
    setActiveTenantState(tenant);
    if (typeof window !== 'undefined') localStorage.setItem(STORAGE_KEY, tenant.id);
  }, []);

  const signOut = React.useCallback(async () => {
    await supabase.auth.signOut();
    if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY);
    setUser(null);
    setProfile(null);
    setSession(null);
    setTenants([]);
    setActiveTenantState(null);
    setActiveMember(null);
  }, [supabase]);

  React.useEffect(() => {
    let mounted = true;

    const init = async () => {
      const { data: { session: s } } = await supabase.auth.getSession();
      if (!mounted) return;
      setSession(s);
      setUser(s?.user ?? null);

      if (s?.user) {
        const [p, { tenants: tenantList, members }] = await Promise.all([
          loadProfile(s.user.id),
          loadTenants(s.user.id),
        ]);
        if (!mounted) return;
        setProfile(p);
        setTenants(tenantList);
        if (tenantList.length > 0) {
          const storedId = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
          const stored = tenantList.find((t) => t.id === storedId);
          const target = stored || tenantList[0];
          setActiveTenantState(target);
          const member = members.find((m) => m.tenant_id === target.id) || null;
          setActiveMember(member);
        }
      }
      setLoading(false);
    };

    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      (async () => {
        if (event === 'SIGNED_OUT') {
          if (mounted) {
            setUser(null);
            setProfile(null);
            setSession(null);
            setTenants([]);
            setActiveTenantState(null);
            setActiveMember(null);
          }
          return;
        }
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          if (!s) return;
          if (mounted) {
            setSession(s);
            setUser(s.user);
          }
          const [p, { tenants: tenantList, members }] = await Promise.all([
            loadProfile(s.user.id),
            loadTenants(s.user.id),
          ]);
          if (!mounted) return;
          setProfile(p);
          setTenants(tenantList);
          if (tenantList.length > 0) {
            const storedId = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
            const stored = tenantList.find((t) => t.id === storedId);
            const target = stored || tenantList[0];
            setActiveTenantState(target);
            const member = members.find((m) => m.tenant_id === target.id) || null;
            setActiveMember(member);
          }
        }
      })();
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase, loadProfile, loadTenants]);

  const value: AuthContextValue = {
    user,
    profile,
    session,
    tenants,
    activeTenant,
    activeMember,
    loading,
    setActiveTenant,
    refreshTenants,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
