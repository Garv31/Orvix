'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { CreditCard, Check, Loader2, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

const PLANS = [
  {
    name: 'Free',
    price: '$0',
    period: '/mo',
    features: ['Up to 3 projects', '5 team members', '1 GB storage', 'Community support'],
  },
  {
    name: 'Pro',
    price: '$29',
    period: '/mo',
    features: [
      'Unlimited projects',
      'Unlimited members',
      '50 GB storage',
      'Real-time updates',
      'Activity logs',
      'Priority support',
    ],
    popular: true,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    features: [
      'Everything in Pro',
      'Unlimited storage',
      'SSO & SAML',
      'Custom roles',
      'Dedicated support',
      'SLA guarantee',
    ],
  },
];

export default function BillingPage() {
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const isAdmin = activeMember?.role === 'admin';
  const [subscription, setSubscription] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!activeTenant) return;
    supabase
      .from('subscriptions')
      .select('*')
      .eq('tenant_id', activeTenant.id)
      .maybeSingle()
      .then(({ data }) => {
        setSubscription(data);
        setLoading(false);
      });
  }, [activeTenant, supabase]);

  const handleUpgrade = (plan: string) => {
    if (!isAdmin) {
      toast({
        title: 'Admin only',
        description: 'Only organization admins can manage billing.',
        variant: 'destructive',
      });
      return;
    }
    toast({
      title: 'Stripe not configured',
      description: 'Connect Stripe to enable checkout. See the setup instructions below.',
    });
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Billing</h1>
        <p className="text-sm text-muted-foreground">
          Manage your subscription and payment method.
        </p>
      </div>

      {/* Current plan */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <h3 className="text-lg font-semibold">Current Plan</h3>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                You are on the <span className="font-medium text-foreground capitalize">{subscription?.plan || activeTenant?.plan || 'free'}</span> plan.
              </p>
            </div>
            <Badge className="capitalize" variant="outline">
              {subscription?.status || 'active'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Plans */}
      <div className="grid gap-6 lg:grid-cols-3">
        {PLANS.map((plan, i) => {
          const isCurrent = (subscription?.plan || 'free') === plan.name.toLowerCase();
          return (
            <motion.div
              key={plan.name}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <Card className={`relative h-full ${plan.popular ? 'border-primary shadow-xl shadow-primary/10' : ''}`}>
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                    Most Popular
                  </div>
                )}
                <CardContent className="p-6">
                  <h3 className="text-lg font-semibold">{plan.name}</h3>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-3xl font-bold">{plan.price}</span>
                    <span className="text-muted-foreground">{plan.period}</span>
                  </div>
                  <ul className="mt-6 space-y-2">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-sm">
                        <Check className="h-4 w-4 text-primary" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Button
                    className="mt-6 w-full"
                    variant={isCurrent ? 'outline' : plan.popular ? 'default' : 'outline'}
                    disabled={isCurrent}
                    onClick={() => handleUpgrade(plan.name)}
                  >
                    {isCurrent ? (
                      'Current plan'
                    ) : (
                      <>
                        <Sparkles className="mr-2 h-4 w-4" />
                        Upgrade to {plan.name}
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {!isAdmin && (
        <p className="text-center text-sm text-muted-foreground">
          Only organization admins can manage billing.
        </p>
      )}
    </div>
  );
}
