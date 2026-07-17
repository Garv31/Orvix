export type Tenant = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  stripe_customer_id: string | null;
  created_at: string;
};

export type TenantMember = {
  id: string;
  tenant_id: string;
  user_id: string;
  role: 'admin' | 'member';
  joined_at: string;
  profile?: Profile;
};

export type Profile = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type Project = {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  status: 'active' | 'archived' | 'on_hold';
  created_by: string;
  created_at: string;
  updated_at: string;
  created_by_profile?: Profile;
  task_count?: number;
};

export type Task = {
  id: string;
  tenant_id: string;
  project_id: string;
  assignee_id: string | null;
  title: string;
  description: string | null;
  status: 'todo' | 'in_progress' | 'in_review' | 'done' | 'cancelled';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  due_date: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  assignee_profile?: Profile;
  created_by_profile?: Profile;
  comments_count?: number;
  attachments_count?: number;
};

export type Comment = {
  id: string;
  tenant_id: string;
  task_id: string;
  user_id: string;
  body: string;
  created_at: string;
  profile?: Profile;
};

export type TaskAttachment = {
  id: string;
  tenant_id: string;
  task_id: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  uploaded_by: string;
  created_at: string;
  profile?: Profile;
};

export type ActivityLog = {
  id: string;
  tenant_id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, any>;
  created_at: string;
  profile?: Profile;
};

export type Notification = {
  id: string;
  tenant_id: string;
  user_id: string;
  type: string;
  message: string;
  read: boolean;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
};

export type Subscription = {
  id: string;
  tenant_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: string;
  status: string;
  current_period_end: string | null;
  created_at: string;
  updated_at: string;
};
