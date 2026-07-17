'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import {
  FolderKanban,
  CheckSquare,
  Clock,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

type Stats = {
  totalProjects: number;
  activeProjects: number;
  totalTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  todoTasks: number;
  overdueTasks: number;
  completionRate: number;
};

type TrendPoint = { date: string; created: number; completed: number };
type StatusData = { name: string; value: number; fill: string };
type PriorityData = { priority: string; count: number };

const STATUS_COLORS: Record<string, string> = {
  todo: 'hsl(var(--chart-2))',
  in_progress: 'hsl(var(--chart-3))',
  in_review: 'hsl(var(--chart-4))',
  done: 'hsl(var(--chart-1))',
  cancelled: 'hsl(var(--muted-foreground))',
};

export default function DashboardPage() {
  const { activeTenant } = useAuth();
  const supabase = createClient();
  const [stats, setStats] = React.useState<Stats | null>(null);
  const [trend, setTrend] = React.useState<TrendPoint[]>([]);
  const [statusData, setStatusData] = React.useState<StatusData[]>([]);
  const [priorityData, setPriorityData] = React.useState<PriorityData[]>([]);
  const [recentActivity, setRecentActivity] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadAll = React.useCallback(async () => {
    if (!activeTenant) return;
    const tid = activeTenant.id;

    const [projects, activeProjects, tasks, overdue] = await Promise.all([
      supabase.from('projects').select('*', { count: 'exact', head: true }).eq('tenant_id', tid),
      supabase.from('projects').select('*', { count: 'exact', head: true }).eq('tenant_id', tid).eq('status', 'active'),
      supabase.from('tasks').select('status, priority, created_at').eq('tenant_id', tid),
      supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('tenant_id', tid).lt('due_date', new Date().toISOString()).neq('status', 'done'),
    ]);

    const tasksData = tasks.data || [];
    const done = tasksData.filter((t: any) => t.status === 'done').length;
    const inProgress = tasksData.filter((t: any) => t.status === 'in_progress').length;
    const todo = tasksData.filter((t: any) => t.status === 'todo').length;

    setStats({
      totalProjects: projects.count || 0,
      activeProjects: activeProjects.count || 0,
      totalTasks: tasksData.length,
      doneTasks: done,
      inProgressTasks: inProgress,
      todoTasks: todo,
      overdueTasks: overdue.count || 0,
      completionRate: tasksData.length > 0 ? Math.round((done / tasksData.length) * 100) : 0,
    });

    // Trend data (last 14 days)
    const days: TrendPoint[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const created = tasksData.filter((t: any) => t.created_at?.startsWith(dateStr)).length;
      days.push({ date: d.toLocaleDateString('en', { month: 'short', day: 'numeric' }), created, completed: 0 });
    }
    setTrend(days);

    // Status breakdown
    const statusCounts: Record<string, number> = {};
    tasksData.forEach((t: any) => {
      statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
    });
    setStatusData(
      Object.entries(statusCounts).map(([name, value]) => ({
        name: name.replace('_', ' '),
        value,
        fill: STATUS_COLORS[name] || 'hsl(var(--muted-foreground))',
      }))
    );

    // Priority breakdown
    const priorityCounts: Record<string, number> = {};
    tasksData.forEach((t: any) => {
      priorityCounts[t.priority] = (priorityCounts[t.priority] || 0) + 1;
    });
    const order = ['urgent', 'high', 'medium', 'low'];
    setPriorityData(
      order.map((p) => ({ priority: p, count: priorityCounts[p] || 0 })).filter((p) => p.count > 0)
    );

    // Recent activity
    const { data: activity } = await supabase
      .from('activity_logs')
      .select('*, profile:profiles!activity_logs_user_id_fkey(full_name, avatar_url)')
      .eq('tenant_id', tid)
      .order('created_at', { ascending: false })
      .limit(8);
    setRecentActivity(activity || []);

    setLoading(false);
  }, [activeTenant, supabase]);

  React.useEffect(() => {
    loadAll();

    if (!activeTenant) return;

    const channel = supabase
      .channel('dashboard-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `tenant_id=eq.${activeTenant.id}` },
        () => loadAll()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'projects', filter: `tenant_id=eq.${activeTenant.id}` },
        () => loadAll()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeTenant, supabase, loadAll]);

  if (loading || !stats) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const statCards = [
    { label: 'Total Projects', value: stats.totalProjects, sub: `${stats.activeProjects} active`, icon: FolderKanban, color: 'text-chart-2' },
    { label: 'Total Tasks', value: stats.totalTasks, sub: `${stats.inProgressTasks} in progress`, icon: CheckSquare, color: 'text-chart-3' },
    { label: 'Completion Rate', value: `${stats.completionRate}%`, sub: `${stats.doneTasks} done`, icon: TrendingUp, color: 'text-chart-1' },
    { label: 'Overdue', value: stats.overdueTasks, sub: 'needs attention', icon: AlertCircle, color: 'text-destructive' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Overview of {activeTenant?.name}&apos;s workspace activity.
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card, i) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{card.label}</p>
                    <p className="mt-1 text-3xl font-bold">{card.value}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
                  </div>
                  <div className={`flex h-12 w-12 items-center justify-center rounded-lg bg-card ${card.color}`}>
                    <card.icon className="h-6 w-6" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Trend chart */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="lg:col-span-2"
        >
          <Card>
            <CardHeader>
              <CardTitle>Task Creation Trend</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={trend}>
                  <defs>
                    <linearGradient id="colorCreated" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--chart-1))" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="created"
                    stroke="hsl(var(--chart-1))"
                    strokeWidth={2}
                    fill="url(#colorCreated)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </motion.div>

        {/* Status pie */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
        >
          <Card>
            <CardHeader>
              <CardTitle>Task Status</CardTitle>
            </CardHeader>
            <CardContent>
              {statusData.length === 0 ? (
                <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
                  No tasks yet
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={statusData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                    >
                      {statusData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      iconType="circle"
                      wrapperStyle={{ fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Priority + Activity */}
      <div className="grid gap-4 lg:grid-cols-3">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <Card>
            <CardHeader>
              <CardTitle>Tasks by Priority</CardTitle>
            </CardHeader>
            <CardContent>
              {priorityData.length === 0 ? (
                <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                  No tasks yet
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={priorityData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="priority" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {priorityData.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={
                            entry.priority === 'urgent'
                              ? 'hsl(var(--destructive))'
                              : entry.priority === 'high'
                              ? 'hsl(var(--chart-3))'
                              : entry.priority === 'medium'
                              ? 'hsl(var(--chart-2))'
                              : 'hsl(var(--chart-1))'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Recent activity */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="lg:col-span-2"
        >
          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {recentActivity.length === 0 ? (
                <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                  No activity yet
                </div>
              ) : (
                recentActivity.map((log, i) => (
                  <motion.div
                    key={log.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className="flex items-start gap-3 border-b border-border/50 pb-3 last:border-0 last:pb-0"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm">
                        <span className="font-medium">{log.profile?.full_name || 'Someone'}</span>{' '}
                        <span className="text-muted-foreground">
                          {log.action.replace(/_/g, ' ')}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {log.entity_type || 'system'}
                    </Badge>
                  </motion.div>
                ))
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
