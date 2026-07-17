# Orvix — Build. Scale. Secure.

A production-grade multi-tenant SaaS application for project & task management with role-based access control, real-time updates, analytics, and an admin dashboard.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 13 (App Router) + TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| Animation | Framer Motion |
| Database | PostgreSQL via Supabase |
| Auth | Supabase Auth (JWT access + refresh tokens) |
| Real-time | Supabase Realtime (Postgres CDC) |
| File Storage | Supabase Storage |
| API | Next.js Route Handlers (REST-style) |
| Background Jobs | Supabase Edge Functions (cron) |
| Deployment | Vercel |

## Features

- **Multi-Tenant Architecture** — Every table is scoped by `tenant_id` with Row-Level Security enforcing isolation at the database level.
- **Role-Based Access Control** — Admin and Member roles with database-enforced permission checks (admins can delete projects, manage members, access billing).
- **JWT Authentication** — Supabase Auth handles access + refresh token flow natively (login, register, logout, auto-refresh).
- **Project & Task CRUD** — Full CRUD with Kanban board view, inline status changes, and priority management.
- **Real-Time Updates** — Live task updates, comments, notifications, and dashboard stats via Supabase Realtime.
- **Dashboard Analytics** — Area charts, pie charts, and bar charts summarizing tenant activity with live updates.
- **Pagination, Search, Filter & Sort** — On all major list views (projects, tasks, activity logs).
- **File Upload** — Attach files to tasks via Supabase Storage with signed download URLs.
- **Activity / Audit Logs** — Every action (project created, task updated, member invited) is logged with user, entity, and metadata.
- **Notifications** — Per-user notification feed with real-time delivery and unread badges.
- **Dark Mode** — Defaults to a sleek black/dark theme with a light mode toggle.
- **Security Hardening** — Rate limiting (100 req/min), security headers (X-Frame-Options, CSP, HSTS), input validation (Zod), and centralized error handling.
- **Background Jobs** — Cron edge function sends due-soon task notifications.
- **Stripe Billing** — Subscription tiers (Free, Pro, Enterprise) with billing management UI.

## Architecture

```
Client (Browser)
  ↓
Middleware (rate limiting + security headers + session refresh)
  ↓
Next.js Route Handlers (API routes with validation + auth)
  ↓
Supabase (RLS policies enforce tenant isolation)
  ↓
PostgreSQL (multi-tenant schema)
```

### Multi-Tenancy Strategy

Orvix uses **tenant_id scoping** on every table with **Row-Level Security (RLS)** policies:

- Every tenant-scoped table has a `tenant_id` column.
- RLS policies verify membership via `EXISTS (SELECT 1 FROM tenant_members WHERE ...)` on every query.
- Admin-only operations (delete project, manage members, billing) additionally check `role = 'admin'` via the `is_tenant_admin()` helper function.
- A `SECURITY DEFINER` function `is_tenant_admin(tenant_id, user_id)` is used for admin checks.

### Authentication

Supabase Auth is used for the JWT access + refresh token flow:
- **Access tokens** are short-lived JWTs included in every request.
- **Refresh tokens** automatically renew sessions via middleware.
- The `onAuthStateChange` listener updates the UI in real-time when sessions expire or refresh.
- A trigger auto-creates a `profiles` row when a new user signs up.

## Database Schema

```
tenants (id, name, slug, plan, stripe_customer_id)
  ├── tenant_members (tenant_id, user_id, role)
  ├── projects (tenant_id, name, description, status, created_by)
  │     └── tasks (tenant_id, project_id, assignee_id, title, status, priority, due_date)
  │           ├── comments (tenant_id, task_id, user_id, body)
  │           └── task_attachments (tenant_id, task_id, file_path, file_name, file_size)
  ├── activity_logs (tenant_id, user_id, action, entity_type, entity_id, metadata)
  ├── notifications (tenant_id, user_id, type, message, read)
  └── subscriptions (tenant_id, stripe_customer_id, stripe_subscription_id, plan, status)

profiles (id FK auth.users, full_name, avatar_url)
```

### ER Diagram

```
auth.users ──< profiles
auth.users ──< tenant_members >── tenants
tenants ──< projects ──< tasks ──< comments
tenants ──< projects ──< tasks ──< task_attachments
tenants ──< activity_logs
tenants ──< notifications
tenants ──< subscriptions
```

## API Documentation

The OpenAPI/Swagger specification is available at `/public/openapi.json`. Import it into [Swagger Editor](https://editor.swagger.io/) or Postman to explore the API.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/projects` | List projects (paginated, searchable) |
| POST | `/api/projects` | Create project |
| GET | `/api/tasks` | List tasks (paginated, filterable, sortable) |
| POST | `/api/tasks` | Create task |
| GET | `/api/activity` | List activity logs (paginated) |

### Error Shape

All errors follow a consistent shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Title is required",
    "details": {}
  }
}
```

Common error codes: `UNAUTHORIZED`, `FORBIDDEN`, `BAD_REQUEST`, `VALIDATION_ERROR`, `RATE_LIMITED`, `QUERY_FAILED`, `INSERT_FAILED`.

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. The Supabase environment variables are pre-configured in `.env`.

3. Run the development server:
   ```bash
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000) and register a new account.

## Project Structure

```
app/
  (auth)/              # Auth pages (login, register)
  (app)/               # Authenticated app routes
    dashboard/
    projects/
    tasks/
    team/
    activity/
    billing/
    settings/
  api/                 # REST API routes
  onboarding/          # Create organization
  layout.tsx
middleware.ts          # Rate limiting + security headers
components/
  layout/              # Sidebar, topbar, app shell
  providers/           # Auth context provider
  ui/                  # shadcn/ui components
  shared/              # Loading states, confirm dialog
lib/
  supabase/            # Browser + server Supabase clients
  api/                 # Rate limiting, auth helpers
  types.ts             # TypeScript types
supabase/
  functions/           # Edge functions (cron notifications)
public/
  openapi.json         # API documentation
```

## Stripe Setup

To enable payment processing:

1. [Create a Stripe account](https://dashboard.stripe.com/register) if you haven't already.
2. Navigate to the [Developers section](https://dashboard.stripe.com/apikeys) in your Stripe Dashboard.
3. Get your Stripe secret key.
4. Once you have your Stripe secret key, add it to the project to enable checkout.

https://bolt.new/setup/stripe

## License

MIT
