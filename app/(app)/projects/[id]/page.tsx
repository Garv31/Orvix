'use client';

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Plus, CheckSquare, Calendar, Flag, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import type { Project, Task } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/shared/loading-states';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const STATUS_COLORS: Record<string, string> = {
  todo: 'bg-chart-2/15 text-chart-2 border-chart-2/30',
  in_progress: 'bg-chart-3/15 text-chart-3 border-chart-3/30',
  in_review: 'bg-chart-4/15 text-chart-4 border-chart-4/30',
  done: 'bg-primary/15 text-primary border-primary/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const projectId = params.id as string;

  const [project, setProject] = React.useState<Project | null>(null);
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState('');
  const [newPriority, setNewPriority] = React.useState('medium');
  const [creating, setCreating] = React.useState(false);

  const loadAll = React.useCallback(async () => {
    const { data: proj } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .maybeSingle();
    setProject(proj as Project | null);

    const { data: taskList } = await supabase
      .from('tasks')
      .select(
        '*, assignee_profile:profiles!tasks_assignee_id_fkey(full_name, avatar_url)'
      )
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });
    setTasks((taskList || []) as Task[]);
    setLoading(false);
  }, [projectId, supabase]);

  React.useEffect(() => {
    loadAll();

    const channel = supabase
      .channel(`project-${projectId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `project_id=eq.${projectId}` },
        () => loadAll()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'projects', filter: `id=eq.${projectId}` },
        () => loadAll()
      )
      .subscribe();

        return () => { supabase.removeChannel(channel); };
  }, [projectId, supabase, loadAll]);

  const handleCreate = async () => {
    if (!newTitle.trim() || !activeTenant || !activeMember) return;
    setCreating(true);
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        tenant_id: activeTenant.id,
        project_id: projectId,
        title: newTitle,
        priority: newPriority,
        created_by: activeMember.user_id,
      })
      .select()
      .single();
    if (error) {
      toast({ title: 'Create failed', description: error.message, variant: 'destructive' });
    } else {
      await supabase.from('activity_logs').insert({
        tenant_id: activeTenant.id,
        user_id: activeMember.user_id,
        action: 'task.created',
        entity_type: 'task',
        entity_id: data.id,
        metadata: { title: newTitle },
      });
      toast({ title: 'Task created' });
      setNewTitle('');
      setCreateOpen(false);
      loadAll();
    }
    setCreating(false);
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Project not found.</p>
        <Button onClick={() => router.push('/projects')}>Back to projects</Button>
      </div>
    );
  }

  const grouped = {
    todo: tasks.filter((t) => t.status === 'todo'),
    in_progress: tasks.filter((t) => t.status === 'in_progress'),
    in_review: tasks.filter((t) => t.status === 'in_review'),
    done: tasks.filter((t) => t.status === 'done'),
  };

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => router.push('/projects')} className="gap-2">
        <ArrowLeft className="h-4 w-4" />
        Back to projects
      </Button>

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {project.description || 'No description'}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" />
          Add Task
        </Button>
      </div>

      {/* Kanban-style board */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Object.entries(grouped).map(([status, statusTasks]) => (
          <div key={status} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold capitalize">{status.replace('_', ' ')}</h3>
              <Badge variant="outline" className="text-xs">
                {statusTasks.length}
              </Badge>
            </div>
            <div className="space-y-2">
              <AnimatePresence mode="popLayout">
                {statusTasks.map((task, i) => (
                  <motion.div
                    key={task.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ delay: i * 0.02 }}
                  >
                    <Link href={`/tasks/${task.id}`}>
                      <Card className="cursor-pointer transition-colors hover:border-primary/40">
                        <CardContent className="p-4">
                          <p className={cn('text-sm font-medium', task.status === 'done' && 'line-through text-muted-foreground')}>
                            {task.title}
                          </p>
                          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                            <Flag className="h-3 w-3" />
                            <span className="capitalize">{task.priority}</span>
                            {task.due_date && (
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {new Date(task.due_date).toLocaleDateString()}
                              </span>
                            )}
                            {task.assignee_profile && (
                              <Avatar className="ml-auto h-5 w-5">
                                <AvatarImage src={task.assignee_profile.avatar_url || undefined} />
                                <AvatarFallback className="text-[10px]">
                                  {task.assignee_profile.full_name?.[0]?.toUpperCase() || '?'}
                                </AvatarFallback>
                              </Avatar>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  </motion.div>
                ))}
              </AnimatePresence>
              {statusTasks.length === 0 && (
                <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                  No tasks
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Quick create dialog */}
      <AnimatePresence>
        {createOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreateOpen(false)}
              className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.15 }}
              className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-2xl"
            >
              <h2 className="text-lg font-semibold">New task in {project.name}</h2>
              <div className="mt-4 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="taskTitle">Task title</Label>
                  <Input
                    id="taskTitle"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="What needs to be done?"
                    onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label>Priority</Label>
                  <Select value={newPriority} onValueChange={setNewPriority}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="outline" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleCreate} disabled={creating || !newTitle.trim()}>
                    {creating ? 'Creating...' : 'Create task'}
                  </Button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
