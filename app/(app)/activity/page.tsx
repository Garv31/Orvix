'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ScrollText, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/shared/loading-states';

export default function ActivityPage() {
  const { activeTenant } = useAuth();
  const supabase = createClient();
  const [logs, setLogs] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [hasMore, setHasMore] = React.useState(true);
  const pageSize = 20;

  const loadLogs = React.useCallback(
    async (pageNum: number, reset = false) => {
      if (!activeTenant) return;
      const from = (pageNum - 1) * pageSize;
      const to = from + pageSize - 1;
      const { data } = await supabase
        .from('activity_logs')
        .select('*, profile:profiles!activity_logs_user_id_fkey(full_name, avatar_url)')
        .eq('tenant_id', activeTenant.id)
        .order('created_at', { ascending: false })
        .range(from, to);
      const newLogs = data || [];
      setLogs((prev) => (reset ? newLogs : [...prev, ...newLogs]));
      setHasMore(newLogs.length === pageSize);
      setLoading(false);
    },
    [activeTenant, supabase]
  );

  React.useEffect(() => {
    loadLogs(1, true);
  }, [loadLogs]);

  // Realtime
  React.useEffect(() => {
    if (!activeTenant) return;
    const channel = supabase
      .channel('activity-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'activity_logs', filter: `tenant_id=eq.${activeTenant.id}` },
        () => loadLogs(1, true)
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeTenant, supabase, loadLogs]);

  const actionLabel = (action: string) => action.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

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
        <h1 className="text-2xl font-bold tracking-tight">Activity Log</h1>
        <p className="text-sm text-muted-foreground">
          Audit trail of all actions in {activeTenant?.name}.
        </p>
      </div>

      {logs.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No activity yet"
          description="Actions performed by your team will appear here in real-time."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              <AnimatePresence initial={false}>
                {logs.map((log, i) => (
                  <motion.div
                    key={log.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.01, 0.3) }}
                    className="flex items-start gap-3 p-4"
                  >
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage src={log.profile?.avatar_url || undefined} />
                      <AvatarFallback className="text-xs">
                        {log.profile?.full_name?.[0]?.toUpperCase() || '?'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">
                          {log.profile?.full_name || 'Unknown'}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {actionLabel(log.action)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-3">
                        <span className="text-xs text-muted-foreground">
                          {new Date(log.created_at).toLocaleString()}
                        </span>
                        {log.entity_type && (
                          <Badge variant="outline" className="text-xs">
                            {log.entity_type}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </CardContent>
        </Card>
      )}

      {hasMore && logs.length > 0 && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => {
              setPage(page + 1);
              loadLogs(page + 1);
            }}
          >
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
