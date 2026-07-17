'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  FolderKanban,
  Trash2,
  Edit2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Archive,
} from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import { useDataTable, type SortState } from '@/hooks/use-data-table';
import type { Project } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { TableSkeleton, EmptyState } from '@/components/shared/loading-states';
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

export default function ProjectsPage() {
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const router = useRouter();
  const isAdmin = activeMember?.role === 'admin';

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editProject, setEditProject] = React.useState<Project | null>(null);
  const [deleteProject, setDeleteProject] = React.useState<Project | null>(null);
  const [deleteLoading, setDeleteLoading] = React.useState(false);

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
  .from('projects')
  .select('*', { count: 'exact' })
  .eq('tenant_id', activeTenant.id);
      if (params.search) {
        query = query.or(`name.ilike.%${params.search}%,description.ilike.%${params.search}%`);
      }
      if (params.filters.status) {
        query = query.eq('status', params.filters.status);
      }
      if (params.sort) {
        query = query.order(params.sort.column, {
          ascending: params.sort.direction === 'asc',
        });
      } else {
        query = query.order('created_at', { ascending: false });
      }

      const from = (params.page - 1) * params.pageSize;
      const to = from + params.pageSize - 1;
      query = query.range(from, to);

      const { data, count, error } = await query;
      if (error) return { data: [], total: 0 };

      const projectsWithCounts = await Promise.all(
        (data || []).map(async (p: any) => {
          const { count } = await supabase
            .from('tasks')
            .select('*', { count: 'exact', head: true })
            .eq('project_id', p.id);
          return { ...p, task_count: count || 0 } as Project;
        })
      );

      return { data: projectsWithCounts, total: count || 0 };
    },
    [activeTenant, supabase]
  );

  const table = useDataTable<Project>({ fetchFn, pageSize: 9 });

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
    if (!deleteProject) return;
    setDeleteLoading(true);
    const { error } = await supabase.from('projects').delete().eq('id', deleteProject.id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    } else {
      await logActivity('project.deleted', 'project', deleteProject.id, { name: deleteProject.name });
      toast({ title: 'Project deleted', description: `${deleteProject.name} was removed.` });
      table.reload();
    }
    setDeleteLoading(false);
    setDeleteProject(null);
  };

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      active: 'bg-primary/15 text-primary border-primary/30',
      archived: 'bg-muted text-muted-foreground border-border',
      on_hold: 'bg-chart-3/15 text-chart-3 border-chart-3/30',
    };
    return map[status] || map.active;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">Manage your team&apos;s projects.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-2">
          <Plus className="h-4 w-4" />
          New Project
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search projects..."
            value={table.search}
            onChange={(e) => table.setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={table.filters.status || 'all'}
          onValueChange={(v) => table.setFilter('status', v === 'all' ? '' : v)}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="on_hold">On Hold</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      {table.loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-32 shimmer rounded-xl" />
          ))}
        </div>
      ) : table.data.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create your first project to start organizing tasks and collaborating with your team."
          action={
            <Button onClick={() => setCreateOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" />
              Create project
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {table.data.map((project, i) => (
                <motion.div
                  key={project.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: i * 0.03 }}
                >
                  <Card
                    className="group cursor-pointer transition-colors hover:border-primary/50"
                    onClick={() => router.push(`/projects/${project.id}`)}
                  >
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <FolderKanban className="h-5 w-5" />
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              onClick={(e) => e.stopPropagation()}
                              className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent group-hover:opacity-100"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditProject(project);
                              }}
                            >
                              <Edit2 className="mr-2 h-4 w-4" />
                              Edit
                            </DropdownMenuItem>
                            {isAdmin && (
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteProject(project);
                                }}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <h3 className="mt-3 font-semibold leading-tight">{project.name}</h3>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {project.description || 'No description'}
                      </p>
                      <div className="mt-4 flex items-center justify-between">
                        <Badge className={statusBadge(project.status)} variant="outline">
                          {project.status.replace('_', ' ')}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {project.task_count || 0} tasks
                        </span>
                      </div>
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
      <ProjectFormDialog
        open={createOpen || !!editProject}
        project={editProject}
        onClose={() => {
          setCreateOpen(false);
          setEditProject(null);
        }}
        onSaved={() => {
          table.reload();
          setCreateOpen(false);
          setEditProject(null);
        }}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!deleteProject}
        onClose={() => setDeleteProject(null)}
        onConfirm={handleDelete}
        title="Delete project?"
        description={`This will permanently delete "${deleteProject?.name}" and all its tasks. This action cannot be undone.`}
        confirmLabel="Delete"
        loading={deleteLoading}
        destructive
      />
    </div>
  );
}

function ProjectFormDialog({
  open,
  project,
  onClose,
  onSaved,
}: {
  open: boolean;
  project: Project | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [status, setStatus] = React.useState('active');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description || '');
      setStatus(project.status);
    } else {
      setName('');
      setDescription('');
      setStatus('active');
    }
  }, [project, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenant || !activeMember) return;
    setLoading(true);

    if (project) {
      const { error } = await supabase
        .from('projects')
        .update({ name, description, status })
        .eq('id', project.id);
      if (error) {
        toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      } else {
        await supabase.from('activity_logs').insert({
          tenant_id: activeTenant.id,
          user_id: activeMember.user_id,
          action: 'project.updated',
          entity_type: 'project',
          entity_id: project.id,
          metadata: { name },
        });
        toast({ title: 'Project updated' });
        onSaved();
      }
    } else {
      const { data, error } = await supabase
        .from('projects')
        .insert({
          tenant_id: activeTenant.id,
          name,
          description,
          status,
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
          action: 'project.created',
          entity_type: 'project',
          entity_id: data.id,
          metadata: { name },
        });
        toast({ title: 'Project created' });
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
    className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-2xl"
  >
            <h2 className="text-lg font-semibold">{project ? 'Edit project' : 'New project'}</h2>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Project name"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this project about?"
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="status">Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="on_hold">On Hold</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading ? 'Saving...' : project ? 'Save changes' : 'Create'}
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
