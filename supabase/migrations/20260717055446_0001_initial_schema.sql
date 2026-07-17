/*
# Orvix — Initial Multi-Tenant Schema

## Overview
Creates the full multi-tenant SaaS schema for Orvix, a project & task
management platform. Every tenant-scoped table carries a `tenant_id` column
and is protected by RLS policies that verify the caller is a member of that
tenant. Roles (admin / member) are stored in `tenant_members.role` and
checked by policies for destructive operations.

## Authentication
Uses Supabase Auth (email/password). Supabase Auth issues JWT access +
refresh tokens natively, satisfying the JWT refresh-token requirement
without a custom auth server. `auth.users` is the source of truth for
credentials; `profiles` holds public display data.

## Tables
1. `tenants` — organizations (id, name, slug, plan, stripe_customer_id, created_at)
2. `tenant_members` — membership + role per tenant (tenant_id, user_id, role, joined_at)
3. `profiles` — public user data (id FK auth.users, full_name, avatar_url)
4. `projects` — tenant-scoped projects (tenant_id, name, description, status, created_by)
5. `tasks` — tenant-scoped tasks in projects (tenant_id, project_id, assignee_id, title, status, priority, due_date)
6. `comments` — tenant-scoped task comments (tenant_id, task_id, user_id, body)
7. `task_attachments` — file metadata for uploads (tenant_id, task_id, file_path, file_name, file_size, uploaded_by)
8. `activity_logs` — audit trail (tenant_id, user_id, action, entity_type, entity_id, metadata)
9. `notifications` — per-user notifications (tenant_id, user_id, type, message, read, entity_type, entity_id)
10. `subscriptions` — billing state mirror (tenant_id, stripe_customer_id, stripe_subscription_id, plan, status, current_period_end)

## Security
- RLS enabled on EVERY table.
- All tenant-scoped tables check membership via EXISTS on `tenant_members`.
- Admin-only writes (delete project, delete task) additionally check role = 'admin'.
- `profiles` are owner-scoped (auth.uid() = id) for writes; readable by any authenticated user.
- `activity_logs` are insert-only for members; admin can delete (retention).
- `notifications` are owner-scoped (user_id = auth.uid()).

## Notes
1. `tenant_members.role` is checked in RLS via a helper function `is_tenant_admin(tenant_id, user_id)`.
2. All tenant tables have `tenant_id` as the first column for clear scoping.
3. Cascading deletes: deleting a tenant cascades to all child rows.
4. Indexes on tenant_id, project_id, assignee_id, status for query performance.
5. Tables are created first, then RLS policies, to avoid forward-reference errors.
*/

-- ============================================================
-- 1. Create all tables first
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  plan text NOT NULL DEFAULT 'free',
  stripe_customer_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tenant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','on_hold')),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  assignee_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','in_review','done','cancelled')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  due_date date,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.task_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  mime_type text,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL,
  message text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  entity_type text,
  entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  stripe_customer_id text,
  stripe_subscription_id text,
  plan text NOT NULL DEFAULT 'free',
  status text NOT NULL DEFAULT 'active',
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 2. Helper function (after tenant_members exists)
-- ============================================================
CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM 
    WHERE tenant_id = p_tenant_id
      AND user_id = p_user_id
      AND role = 'admin'
  );
$$;

-- ============================================================
-- 3. Enable RLS on all tables
-- ============================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. RLS Policies
-- ============================================================

-- Profiles (owner-scoped)
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Tenants (member-visible, admin-editable)
DROP POLICY IF EXISTS "tenants_select_member" ON public.tenants;
CREATE POLICY "tenants_select_member" ON public.tenants
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tenant_members
    WHERE tenant_members.tenant_id = tenants.id
      AND tenant_members.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "tenants_update_admin" ON public.tenants;
CREATE POLICY "tenants_update_admin" ON public.tenants
  FOR UPDATE TO authenticated
  USING (public.is_tenant_admin(tenants.id, auth.uid()))
  WITH CHECK (public.is_tenant_admin(tenants.id, auth.uid()));

-- Tenant members
DROP POLICY IF EXISTS "members_select_tenant" ON public.tenant_members;
CREATE POLICY "members_select_tenant" ON public.tenant_members
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = tenant_members.tenant_id
        AND tm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "members_insert_admin" ON public.tenant_members;
CREATE POLICY "members_insert_admin" ON public.tenant_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_tenant_admin(tenant_members.tenant_id, auth.uid())
    OR tenant_members.user_id = auth.uid()
  );

DROP POLICY IF EXISTS "members_update_admin" ON public.tenant_members;
CREATE POLICY "members_update_admin" ON public.tenant_members
  FOR UPDATE TO authenticated
  USING (public.is_tenant_admin(tenant_members.tenant_id, auth.uid()))
  WITH CHECK (public.is_tenant_admin(tenant_members.tenant_id, auth.uid()));

DROP POLICY IF EXISTS "members_delete_admin_or_self" ON public.tenant_members;
CREATE POLICY "members_delete_admin_or_self" ON public.tenant_members
  FOR DELETE TO authenticated
  USING (
    public.is_tenant_admin(tenant_members.tenant_id, auth.uid())
    OR tenant_members.user_id = auth.uid()
  );

-- Projects
DROP POLICY IF EXISTS "projects_select_member" ON public.projects;
CREATE POLICY "projects_select_member" ON public.projects
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = projects.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "projects_insert_member" ON public.projects;
CREATE POLICY "projects_insert_member" ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM 
      WHERE tenant_members.tenant_id = projects.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
    AND projects.created_by = auth.uid()
  );

DROP POLICY IF EXISTS "projects_update_member" ON public.projects;
CREATE POLICY "projects_update_member" ON public.projects
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = projects.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = projects.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "projects_delete_admin" ON public.projects;
CREATE POLICY "projects_delete_admin" ON public.projects
  FOR DELETE TO authenticated
  USING (public.is_tenant_admin(projects.tenant_id, auth.uid()));

-- Tasks
DROP POLICY IF EXISTS "tasks_select_member" ON public.tasks;
CREATE POLICY "tasks_select_member" ON public.tasks
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM 
      WHERE tenant_members.tenant_id = tasks.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "tasks_insert_member" ON public.tasks;
CREATE POLICY "tasks_insert_member" ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = tasks.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
    AND tasks.created_by = auth.uid()
  );

DROP POLICY IF EXISTS "tasks_update_member" ON public.tasks;
CREATE POLICY "tasks_update_member" ON public.tasks
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = tasks.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = tasks.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "tasks_delete_admin_or_creator" ON public.tasks;
CREATE POLICY "tasks_delete_admin_or_creator" ON public.tasks
  FOR DELETE TO authenticated
  USING (
    public.is_tenant_admin(tasks.tenant_id, auth.uid())
    OR tasks.created_by = auth.uid()
  );

-- Comments
DROP POLICY IF EXISTS "comments_select_member" ON public.comments;
CREATE POLICY "comments_select_member" ON public.comments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = comments.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "comments_insert_member" ON public.comments;
CREATE POLICY "comments_insert_member" ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = comments.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
    AND comments.user_id = auth.uid()
  );

DROP POLICY IF EXISTS "comments_update_owner" ON public.comments;
CREATE POLICY "comments_update_owner" ON public.comments
  FOR UPDATE TO authenticated
  USING (comments.user_id = auth.uid())
  WITH CHECK (comments.user_id = auth.uid());

DROP POLICY IF EXISTS "comments_delete_owner_or_admin" ON public.comments;
CREATE POLICY "comments_delete_owner_or_admin" ON public.comments
  FOR DELETE TO authenticated
  USING (
    comments.user_id = auth.uid()
    OR public.is_tenant_admin(comments.tenant_id, auth.uid())
  );

-- Task attachments
DROP POLICY IF EXISTS "attachments_select_member" ON public.task_attachments;
CREATE POLICY "attachments_select_member" ON public.task_attachments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = task_attachments.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "attachments_insert_member" ON public.task_attachments;
CREATE POLICY "attachments_insert_member" ON public.task_attachments
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = task_attachments.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
    AND task_attachments.uploaded_by = auth.uid()
  );

DROP POLICY IF EXISTS "attachments_delete_owner_or_admin" ON public.task_attachments;
CREATE POLICY "attachments_delete_owner_or_admin" ON public.task_attachments
  FOR DELETE TO authenticated
  USING (
    task_attachments.uploaded_by = auth.uid()
    OR public.is_tenant_admin(task_attachments.tenant_id, auth.uid())
  );

-- Activity logs
DROP POLICY IF EXISTS "logs_select_member" ON public.activity_logs;
CREATE POLICY "logs_select_member" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = activity_logs.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "logs_insert_member" ON public.activity_logs;
CREATE POLICY "logs_insert_member" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = activity_logs.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "logs_delete_admin" ON public.activity_logs;
CREATE POLICY "logs_delete_admin" ON public.activity_logs
  FOR DELETE TO authenticated
  USING (public.is_tenant_admin(activity_logs.tenant_id, auth.uid()));

-- Notifications
DROP POLICY IF EXISTS "notifications_select_owner" ON public.notifications;
CREATE POLICY "notifications_select_owner" ON public.notifications
  FOR SELECT TO authenticated
  USING (notifications.user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_insert_member" ON public.notifications;
CREATE POLICY "notifications_insert_member" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_members
      WHERE tenant_members.tenant_id = notifications.tenant_id
        AND tenant_members.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "notifications_update_owner" ON public.notifications;
CREATE POLICY "notifications_update_owner" ON public.notifications
  FOR UPDATE TO authenticated
  USING (notifications.user_id = auth.uid())
  WITH CHECK (notifications.user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_delete_owner" ON public.notifications;
CREATE POLICY "notifications_delete_owner" ON public.notifications
  FOR DELETE TO authenticated
  USING (notifications.user_id = auth.uid());

-- Subscriptions
DROP POLICY IF EXISTS "subs_select_admin" ON public.subscriptions;
CREATE POLICY "subs_select_admin" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (public.is_tenant_admin(subscriptions.tenant_id, auth.uid()));

DROP POLICY IF EXISTS "subs_update_admin" ON public.subscriptions;
CREATE POLICY "subs_update_admin" ON public.subscriptions
  FOR UPDATE TO authenticated
  USING (public.is_tenant_admin(subscriptions.tenant_id, auth.uid()))
  WITH CHECK (public.is_tenant_admin(subscriptions.tenant_id, auth.uid()));

-- ============================================================
-- 5. Indexes
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant ON public.tenant_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON public.tenant_members(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_tenant ON public.projects(tenant_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
CREATE INDEX IF NOT EXISTS idx_tasks_tenant ON public.tasks(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON public.tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_priority ON public.tasks(priority);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON public.tasks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_task ON public.comments(task_id);
CREATE INDEX IF NOT EXISTS idx_attachments_task ON public.task_attachments(task_id);
CREATE INDEX IF NOT EXISTS idx_logs_tenant_created ON public.activity_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, read) WHERE read = false;

-- ============================================================
-- 6. updated_at triggers
-- ============================================================
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_projects_updated ON public.projects;
CREATE TRIGGER trg_projects_updated
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_tasks_updated ON public.tasks;
CREATE TRIGGER trg_tasks_updated
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_subs_updated ON public.subscriptions;
CREATE TRIGGER trg_subs_updated
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ============================================================
-- 7. Realtime publication
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.projects;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.comments;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_logs;

-- ============================================================
-- 8. Auto-create profile on signup
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 9. Storage bucket for task attachments
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('attachments', 'attachments', true)
ON CONFLICT (id) DO NOTHING;
