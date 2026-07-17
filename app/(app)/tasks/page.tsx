'use client';

import * as React from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  CheckSquare,
  Trash2,
  Edit2,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Calendar,
  Flag,
  User,
} from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import { useDataTable, type SortState } from '@/hooks/use-data-table';
import type { Task } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/shared/loading-states';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const STATUS_COLORS: Record<string, string> = {
  todo: 'bg-chart-2/15 text-chart-2 border-chart-2/30',
  in_progress: 'bg-chart-3/15 text-chart-3 border-chart-3/30',
  in_review: 'bg-chart-4/15 text-chart-4 border-chart-4/30',
  done: 'bg-primary/15 text-primary border-primary/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: 'text-chart-1',
  medium: 'text-chart-2',
  high: 'text-chart-3',
  urgent: 'text-destructive',
};

export default function TasksPage() {
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const isAdmin = activeMember?.role === 'admin';

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editTask, setEditTask] = React.useState<Task | null>(null);
  const [deleteTask, setDeleteTask] = React.useState<Task | null>(null);
  const [deleteLoading, setDeleteLoading] = React.useState(false);
  const [projects, setProjects] = React.useState<any[]>([]);

  React.useEffect(() => {
    if (!activeTenant) return;
    supabase
      .from('projects')
      .select('id, name')
      .eq('tenant_id', activeTenant.id)
      .order('name')
      .then(({ data }) => setProjects(data || []));
  }, [activeTenant, supabase]);

  const fetchFn = React.useCallback(
    async (params: {
      page: number;
      pageSize: number;
      search: string;
      sort: SortState | null;
      filters: Record<string, string>;
    }) => {
      if (!activeTenant) return { data: [], total: 0 };
      let query = supabase
        .from('tasks')
        .select('*', { count: 'exact' })
        .eq('tenant_id', activeTenant.id);

      if (params.search) {
        query = query.or(`title.ilike.%${params.search}%,description.ilike.%${params.search}%`);
      }
      if (params.filters.status) query = query.eq('status', params.filters.status);
      if (params.filters.priority) query = query.eq('priority', params.filters.priority);
      if (params.filters.project_id) query = query.eq('project_id', params.filters.project_id);

      if (params.sort) {
        query = query.order(params.sort.column, { ascending: params.sort.direction === 'asc' });
      } else {
        query = query.order('created_at', { ascending: false });
      }

      const from = (params.page - 1) * params.pageSize;
      const to = from + params.pageSize - 1;
      query = query.range(from, to);

      const { data, count, error } = await query;

      console.log("TASK QUERY RESULT", { data, count, error });
      
      if (error) {
        console.error(error);
      }
      
      return {
        data: (data || []) as Task[],
        total: count || 0,
      };
      return { data: (data || []) as Task[], total: count || 0 };
    },
    [activeTenant, supabase]
  );

  const table = useDataTable<Task>({ fetchFn, pageSize: 10 });

  const logActivity = async (action: string, entity: string, id: string, meta?: any) => {
    if (!activeTenant || !activeMember) return;
    await supabase.from('activity_logs').insert({
      tenant_id: activeTenant.id,
      user_id: activeMember.user_id,
      action,
      entity_type: entity,
      entity_id: id,
      metadata: meta || {},
    });
  };

  const handleDelete = async () => {
    if (!deleteTask) return;
    setDeleteLoading(true);
    const { error } = await supabase.from('tasks').delete().eq('id', deleteTask.id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    } else {
      await logActivity('task.deleted', 'task', deleteTask.id, { title: deleteTask.title });
      toast({ title: 'Task deleted' });
      table.reload();
    }
    setDeleteLoading(false);
    setDeleteTask(null);
  };

  const projectName = (pid: string) => projects.find((p) => p.id === pid)?.name || 'Unknown';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tasks</h1>
          <p className="text-sm text-muted-foreground">All tasks across your projects.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" />
          New Task
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search tasks..."
            value={table.search}
            onChange={(e) => table.setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={table.filters.project_id || 'all'}
          onValueChange={(v) => table.setFilter('project_id', v === 'all' ? '' : v)}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Project" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={table.filters.status || 'all'}
          onValueChange={(v) => table.setFilter('status', v === 'all' ? '' : v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="todo">To Do</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="in_review">In Review</SelectItem>
            <SelectItem value="done">Done</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={table.filters.priority || 'all'}
          onValueChange={(v) => table.setFilter('priority', v === 'all' ? '' : v)}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="urgent">Urgent</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="low">Low</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Task list */}
      {table.loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-16 shimmer rounded-lg" />
          ))}
        </div>
      ) : table.data.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks found"
          description="Create a task to start tracking work. Filter by project, status, or priority to find specific tasks."
          action={
            <Button onClick={() => setCreateOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" />
              Create task
            </Button>
          }
        />
      ) : (
        <>
          <div className="space-y-2">
            <AnimatePresence mode="popLayout">
              {table.data.map((task, i) => (
               <motion.div
               key={task.id}
               layout
               initial={{ opacity: 0, y: 8 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, x: -10 }}
               transition={{ delay: i * 0.02 }}
             >
                  <Card className="group transition-colors hover:border-primary/40">
                    <CardContent className="flex items-center gap-4 p-4">
                      <div
                        className={cn(
                          'flex h-2 w-2 shrink-0 rounded-full',
                          task.status === 'done' ? 'bg-primary' : 'bg-muted-foreground/40'
                        )}
                      />
                      <div className="flex-1 min-w-0">
                        <Link
                          href={`/tasks/${task.id}`}
                          className={cn(
                            'font-medium hover:text-primary',
                            task.status === 'done' && 'line-through text-muted-foreground'
                          )}
                        >
                          {task.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{projectName(task.project_id)}</span>
                          {task.due_date && (
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {new Date(task.due_date).toLocaleDateString()}
                            </span>
                          )}
                          <span className={cn('flex items-center gap-1 font-medium', PRIORITY_COLORS[task.priority])}>
                            <Flag className="h-3 w-3" />
                            {task.priority}
                          </span>
                        </div>
                      </div>
                      <Badge className={STATUS_COLORS[task.status]} variant="outline">
                        {task.status.replace('_', ' ')}
                      </Badge>
                      {task.assignee_profile && (
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={task.assignee_profile.avatar_url || undefined} />
                          <AvatarFallback className="text-xs">
                            {task.assignee_profile.full_name?.[0]?.toUpperCase() || '?'}
                          </AvatarFallback>
                        </Avatar>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent group-hover:opacity-100">
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setEditTask(task)}>
                            <Edit2 className="mr-2 h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                          {(isAdmin || task.created_by === activeMember?.user_id) && (
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => setDeleteTask(task)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Delete
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Showing {(table.page - 1) * table.pageSize + 1}-
              {Math.min(table.page * table.pageSize, table.total)} of {table.total}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.setPage(table.page - 1)}
                disabled={table.page <= 1}
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <span className="text-sm text-muted-foreground">
                {table.page} / {table.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.setPage(table.page + 1)}
                disabled={table.page >= table.totalPages}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Create / Edit dialog */}
      <TaskFormDialog
        open={createOpen || !!editTask}
        task={editTask}
        projects={projects}
        onClose={() => {
          setCreateOpen(false);
          setEditTask(null);
        }}
        onSaved={() => {
          table.reload();
          setCreateOpen(false);
          setEditTask(null);
        }}
      />

      <ConfirmDialog
        open={!!deleteTask}
        onClose={() => setDeleteTask(null)}
        onConfirm={handleDelete}
        title="Delete task?"
        description={`This will permanently delete "${deleteTask?.title}". This action cannot be undone.`}
        confirmLabel="Delete"
        loading={deleteLoading}
        destructive
      />
    </div>
  );
}

function TaskFormDialog({
  open,
  task,
  projects,
  onClose,
  onSaved,
}: {
  open: boolean;
  task: Task | null;
  projects: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [status, setStatus] = React.useState('todo');
  const [priority, setPriority] = React.useState('medium');
  const [projectId, setProjectId] = React.useState('');
  const [assigneeId, setAssigneeId] = React.useState('');
  const [dueDate, setDueDate] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [members, setMembers] = React.useState<any[]>([]);

  React.useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description || '');
      setStatus(task.status);
      setPriority(task.priority);
      setProjectId(task.project_id);
      setAssigneeId(task.assignee_id || '');
      setDueDate(task.due_date || '');
    } else {
      setTitle('');
      setDescription('');
      setStatus('todo');
      setPriority('medium');
      setProjectId(projects[0]?.id || '');
      setAssigneeId('');
      setDueDate('');
    }
  }, [task, open, projects]);

  React.useEffect(() => {
    if (!activeTenant) return;
    supabase
      .from('tenant_members')
      .select('user_id, profile:profiles!tenant_members_user_id_fkey(full_name, avatar_url)')
      .eq('tenant_id', activeTenant.id)
      .then(({ data }) => setMembers(data || []));
  }, [activeTenant, supabase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenant || !activeMember || !projectId) return;
    setLoading(true);

    const payload = {
      title,
      description,
      status,
      priority,
      project_id: projectId,
      assignee_id: assigneeId || null,
      due_date: dueDate || null,
    };

    if (task) {
      const { error } = await supabase.from('tasks').update(payload).eq('id', task.id);
      if (error) {
        toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      } else {
        await supabase.from('activity_logs').insert({
          tenant_id: activeTenant.id,
          user_id: activeMember.user_id,
          action: 'task.updated',
          entity_type: 'task',
          entity_id: task.id,
          metadata: { title },
        });
        toast({ title: 'Task updated' });
        onSaved();
      }
    } else {
      const { data, error } = await supabase
        .from('tasks')
        .insert({
          ...payload,
          tenant_id: activeTenant.id,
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
          metadata: { title },
        });
        if (assigneeId && assigneeId !== activeMember.user_id) {
          await supabase.from('notifications').insert({
            tenant_id: activeTenant.id,
            user_id: assigneeId,
            type: 'task.assigned',
            message: `You were assigned to "${title}"`,
            entity_type: 'task',
            entity_id: data.id,
          });
        }
        toast({ title: 'Task created' });
        onSaved();
      }
    }
    setLoading(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm"
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
  <motion.div
    initial={{ opacity: 0, scale: 0.95 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0, scale: 0.95 }}
    transition={{ duration: 0.15 }}
    onClick={(e) => e.stopPropagation()}
    className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
  >
            <h2 className="text-lg font-semibold">{task ? 'Edit task' : 'New task'}</h2>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Task title"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add more details..."
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Project</Label>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select project" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Assignee</Label>
                  <Select value={assigneeId || 'unassigned'} onValueChange={(v) => setAssigneeId(v === 'unassigned' ? '' : v)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {members.map((m: any) => (
                        <SelectItem key={m.user_id} value={m.user_id}>
                          {m.profile?.full_name || 'Unknown'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todo">To Do</SelectItem>
                      <SelectItem value="in_progress">In Progress</SelectItem>
                      <SelectItem value="in_review">In Review</SelectItem>
                      <SelectItem value="done">Done</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Priority</Label>
                  <Select value={priority} onValueChange={setPriority}>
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
              </div>
              <div className="space-y-2">
                <Label htmlFor="dueDate">Due date</Label>
                <Input
                  id="dueDate"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading ? 'Saving...' : task ? 'Save changes' : 'Create'}
                </Button>
              </div>
              </form>
  </motion.div>
</div>
</>
)}
</AnimatePresence>
);
}