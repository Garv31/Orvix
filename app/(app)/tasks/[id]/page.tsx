'use client';

import * as React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Calendar,
  Flag,
  User,
  Paperclip,
  Send,
  Trash2,
  Download,
  Loader2,
  Clock,
} from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { createClient } from '@/lib/supabase/client';
import type { Task, Comment, TaskAttachment } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

const PRIORITY_COLORS: Record<string, string> = {
  low: 'text-chart-1',
  medium: 'text-chart-2',
  high: 'text-chart-3',
  urgent: 'text-destructive',
};

export default function TaskDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { activeTenant, activeMember } = useAuth();
  const supabase = createClient();
  const { toast } = useToast();
  const taskId = params.id as string;

  const [task, setTask] = React.useState<Task | null>(null);
  const [comments, setComments] = React.useState<Comment[]>([]);
  const [attachments, setAttachments] = React.useState<TaskAttachment[]>([]);
  const [newComment, setNewComment] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [commentLoading, setCommentLoading] = React.useState(false);
  const [uploadLoading, setUploadLoading] = React.useState(false);
  const [members, setMembers] = React.useState<any[]>([]);
  const [projects, setProjects] = React.useState<any[]>([]);

  const loadTask = React.useCallback(async () => {
    if (!taskId) return;
    const { data } = await supabase
      .from('tasks')
      .select(
        '*, assignee_profile:profiles!tasks_assignee_id_fkey(full_name, avatar_url), created_by_profile:profiles!tasks_created_by_fkey(full_name, avatar_url)'
      )
      .eq('id', taskId)
      .maybeSingle();
    setTask(data as Task | null);
    setLoading(false);
  }, [taskId, supabase]);

  const loadComments = React.useCallback(async () => {
    const { data } = await supabase
      .from('comments')
      .select('*, profile:profiles!comments_user_id_fkey(full_name, avatar_url)')
      .eq('task_id', taskId)
      .order('created_at', { ascending: true });
    setComments((data || []) as Comment[]);
  }, [taskId, supabase]);

  const loadAttachments = React.useCallback(async () => {
    const { data } = await supabase
      .from('task_attachments')
      .select('*, profile:profiles!task_attachments_uploaded_by_fkey(full_name, avatar_url)')
      .eq('task_id', taskId)
      .order('created_at', { ascending: false });
    setAttachments((data || []) as TaskAttachment[]);
  }, [taskId, supabase]);

  React.useEffect(() => {
    loadTask();
    loadComments();
    loadAttachments();
  }, [loadTask, loadComments, loadAttachments]);

  React.useEffect(() => {
    if (!activeTenant) return;
    supabase
      .from('tenant_members')
      .select('user_id, profile:profiles!tenant_members_user_id_fkey(full_name, avatar_url)')
      .eq('tenant_id', activeTenant.id)
      .then(({ data }) => setMembers(data || []));
    supabase
      .from('projects')
      .select('id, name')
      .eq('tenant_id', activeTenant.id)
      .then(({ data }) => setProjects(data || []));
  }, [activeTenant, supabase]);

  // Realtime subscriptions
  React.useEffect(() => {
    const channel = supabase
      .channel(`task-${taskId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `id=eq.${taskId}` },
        () => loadTask()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments', filter: `task_id=eq.${taskId}` },
        () => loadComments()
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'comments', filter: `task_id=eq.${taskId}` },
        () => loadComments()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'task_attachments', filter: `task_id=eq.${taskId}` },
        () => loadAttachments()
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'task_attachments', filter: `task_id=eq.${taskId}` },
        () => loadAttachments()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [taskId, supabase, loadTask, loadComments, loadAttachments]);

  const updateTask = async (updates: Partial<Task>) => {
    const { error } = await supabase.from('tasks').update(updates).eq('id', taskId);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
    } else {
      if (activeTenant && activeMember) {
        await supabase.from('activity_logs').insert({
          tenant_id: activeTenant.id,
          user_id: activeMember.user_id,
          action: 'task.updated',
          entity_type: 'task',
          entity_id: taskId,
          metadata: updates,
        });
      }
      loadTask();
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim() || !activeTenant || !activeMember) return;
    setCommentLoading(true);
    const { data, error } = await supabase
      .from('comments')
      .insert({
        tenant_id: activeTenant.id,
        task_id: taskId,
        user_id: activeMember.user_id,
        body: newComment,
      })
      .select('*, profile:profiles!comments_user_id_fkey(full_name, avatar_url)')
      .single();
    if (error) {
      toast({ title: 'Comment failed', description: error.message, variant: 'destructive' });
    } else {
      setComments([...comments, data as Comment]);
      setNewComment('');
    }
    setCommentLoading(false);
  };

  const handleDeleteComment = async (id: string) => {
    const { error } = await supabase.from('comments').delete().eq('id', id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    } else {
      setComments(comments.filter((c) => c.id !== id));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeTenant || !activeMember) return;
    setUploadLoading(true);
    const filePath = `${activeTenant.id}/${taskId}/${Date.now()}-${file.name}`;
    const { error: uploadError } = await supabase.storage
      .from('attachments')
      .upload(filePath, file);
    if (uploadError) {
      toast({ title: 'Upload failed', description: uploadError.message, variant: 'destructive' });
      setUploadLoading(false);
      return;
    }
    const { error: metaError } = await supabase.from('task_attachments').insert({
      tenant_id: activeTenant.id,
      task_id: taskId,
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      mime_type: file.type,
      uploaded_by: activeMember.user_id,
    });
    if (metaError) {
      toast({ title: 'Metadata save failed', description: metaError.message, variant: 'destructive' });
    } else {
      toast({ title: 'File uploaded' });
      loadAttachments();
    }
    setUploadLoading(false);
    e.target.value = '';
  };

  const handleDeleteAttachment = async (att: TaskAttachment) => {
    await supabase.storage.from('attachments').remove([att.file_path]);
    await supabase.from('task_attachments').delete().eq('id', att.id);
    setAttachments(attachments.filter((a) => a.id !== att.id));
  };

  const getDownloadUrl = async (path: string) => {
    const { data } = await supabase.storage.from('attachments').createSignedUrl(path, 60);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!task) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Task not found.</p>
        <Button onClick={() => router.push('/tasks')}>Back to tasks</Button>
      </div>
    );
  }

  const projectName = projects.find((p) => p.id === task.project_id)?.name || '';

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => router.push('/tasks')} className="gap-2">
        <ArrowLeft className="h-4 w-4" />
        Back to tasks
      </Button>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main content */}
        <div className="space-y-6 lg:col-span-2">
          {/* Task header */}
          <Card>
            <CardContent className="p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h1 className="text-xl font-bold">{task.title}</h1>
                  {projectName && (
                    <p className="mt-1 text-sm text-muted-foreground">{projectName}</p>
                  )}
                </div>
                <Badge className={STATUS_COLORS[task.status]} variant="outline">
                  {task.status.replace('_', ' ')}
                </Badge>
              </div>
              {task.description && (
                <p className="mt-4 text-sm text-muted-foreground whitespace-pre-wrap">
                  {task.description}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Comments */}
          <Card>
            <CardHeader>
              <CardTitle>Comments ({comments.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-3">
                <Avatar className="h-8 w-8 shrink-0">
                  <AvatarFallback className="text-xs">
                    {(activeMember?.user_id || '?')[0]?.toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 space-y-2">
                  <Textarea
                    placeholder="Write a comment..."
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    rows={2}
                  />
                  <Button size="sm" onClick={handleAddComment} disabled={commentLoading || !newComment.trim()}>
                    {commentLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Comment
                  </Button>
                </div>
              </div>

              <div className="space-y-4 pt-4">
                <AnimatePresence initial={false}>
                  {comments.map((comment, i) => (
                    <motion.div
                      key={comment.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -10 }}
                      transition={{ delay: i * 0.02 }}
                      className="flex gap-3"
                    >
                      <Avatar className="h-8 w-8 shrink-0">
                        <AvatarImage src={comment.profile?.avatar_url || undefined} />
                        <AvatarFallback className="text-xs">
                          {comment.profile?.full_name?.[0]?.toUpperCase() || '?'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">
                            {comment.profile?.full_name || 'Unknown'}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {new Date(comment.created_at).toLocaleString()}
                          </span>
                          {comment.user_id === activeMember?.user_id && (
                            <button
                              onClick={() => handleDeleteComment(comment.id)}
                              className="ml-auto rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-sm whitespace-pre-wrap">{comment.body}</p>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Properties */}
          <Card>
            <CardHeader>
              <CardTitle>Properties</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Status</label>
                <Select value={task.status} onValueChange={(v) => updateTask({ status: v as Task['status'] })}>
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
                <label className="text-xs font-medium text-muted-foreground">Priority</label>
                <Select value={task.priority} onValueChange={(v) => updateTask({ priority: v as Task['priority'] })}>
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
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Assignee</label>
                <Select
                  value={task.assignee_id || 'unassigned'}
                  onValueChange={(v) => updateTask({ assignee_id: v === 'unassigned' ? null : v })}
                >
                  <SelectTrigger>
                    <SelectValue />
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
                <label className="text-xs font-medium text-muted-foreground">Due date</label>
                <Input
                  type="date"
                  value={task.due_date || ''}
                  onChange={(e) => updateTask({ due_date: e.target.value || null })}
                />
              </div>
              <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
                Created {new Date(task.created_at).toLocaleDateString()}
              </div>
            </CardContent>
          </Card>

          {/* Attachments */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Attachments ({attachments.length})</CardTitle>
                <label className="cursor-pointer">
                  <input type="file" className="hidden" onChange={handleFileUpload} />
                  <Button size="sm" variant="outline" asChild>
                    <span className="gap-2 flex items-center">
                      {uploadLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
                      Upload
                    </span>
                  </Button>
                </label>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {attachments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No attachments yet.</p>
              ) : (
                attachments.map((att) => (
                  <div
                    key={att.id}
                    className="group flex items-center gap-3 rounded-lg border border-border p-3"
                  >
                    <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium">{att.file_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {(att.file_size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <button
                      onClick={() => getDownloadUrl(att.file_path)}
                      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    {(att.uploaded_by === activeMember?.user_id || activeMember?.role === 'admin') && (
                      <button
                        onClick={() => handleDeleteAttachment(att)}
                        className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
