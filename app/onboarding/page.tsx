'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader2, Building2, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';

export default function OnboardingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = React.useState(false);
  const [orgName, setOrgName] = React.useState('');
  const [slug, setSlug] = React.useState('');
  const supabase = createClient();

  React.useEffect(() => {
    const check = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        return;
      }
      const { count } = await supabase
        .from('tenant_members')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', session.user.id);
      if (count && count > 0) {
        router.push('/dashboard');
      }
    };
    check();
  }, [router, supabase]);

  const slugify = (s: string) =>
    s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  const handleOrgNameChange = (val: string) => {
    setOrgName(val);
    setSlug(slugify(val));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const {
      data: { session },
    } = await supabase.auth.getSession();
    
    console.log("Session:", session);
    console.log("User ID:", session?.user?.id);
    
    if (!session) {
      router.push("/login");
      return;
    }
    
    const finalSlug = slug || slugify(orgName);
    
    console.log("Session:", session);
    console.log("User ID:", session?.user?.id);
    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .insert({ name: orgName, slug: finalSlug })
      .select()
      .single();

    if (tenantError) {
      toast({
        title: 'Failed to create organization',
        description: tenantError.message,
        variant: 'destructive',
      });
      setLoading(false);
      return;
    }

    const { error: memberError } = await supabase
      .from('tenant_members')
      .insert({
        tenant_id: tenant.id,
        user_id: session.user.id,
        role: 'admin',
      });

    if (memberError) {
      toast({
        title: 'Failed to set up membership',
        description: memberError.message,
        variant: 'destructive',
      });
      setLoading(false);
      return;
    }

    await supabase.from('subscriptions').insert({
      tenant_id: tenant.id,
      plan: 'free',
      status: 'active',
    });

    await supabase.from('activity_logs').insert({
      tenant_id: tenant.id,
      user_id: session.user.id,
      action: 'tenant.created',
      entity_type: 'tenant',
      entity_id: tenant.id,
      metadata: { name: orgName },
    });

    toast({
      title: 'Organization created!',
      description: 'Welcome to your new workspace.',
    });
    router.push('/dashboard');
    router.refresh();
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-md"
      >
        <div className="rounded-xl border border-border bg-card p-8 shadow-xl">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Create your organization</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This is your team&apos;s workspace in Orvix. You can rename it later.
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="orgName">Organization name</Label>
              <Input
                id="orgName"
                type="text"
                placeholder="Acme Inc."
                value={orgName}
                onChange={(e) => handleOrgNameChange(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="slug">Workspace URL</Label>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">orvix.app/</span>
                <Input
                  id="slug"
                  type="text"
                  placeholder="acme"
                  value={slug}
                  onChange={(e) => setSlug(slugify(e.target.value))}
                  className="flex-1"
                />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Create workspace
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
