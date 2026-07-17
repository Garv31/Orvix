# Orvix

Orvix is a modern project management platform designed to help teams collaborate, organize projects, assign tasks, and track progress in real time. It provides a clean, responsive interface with secure authentication and role-based access control.

## Features

- User Authentication (Supabase Auth)
- Multi-Tenant Workspace Support
- Project Management
- Task Management
- Team Management
- Dashboard with Analytics
- Activity Logs
- Notifications
- Role-Based Access Control (Admin & Member)
- Responsive UI
- Dark/Light Theme

## Tech Stack

### Frontend
- Next.js
- React
- TypeScript
- Tailwind CSS
- Framer Motion
- Shadcn UI

### Backend & Database
- Supabase
- PostgreSQL
- Row Level Security (RLS)

### Deployment
- Vercel

## Folder Structure

```
app/
components/
hooks/
lib/
public/
supabase/
middleware.ts
```

## Installation

### Clone the repository

```bash
git clone https://github.com/garv31/Orvix.git
```

### Navigate to the project

```bash
cd Orvix
```

### Install dependencies

```bash
npm install
```

### Create Environment Variables

Create a `.env.local` file and add:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### Run the development server

```bash
npm run dev
```

Visit:

```
http://localhost:3000
```

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| NEXT_PUBLIC_SUPABASE_URL | Supabase Project URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Supabase Anonymous Key |

---

## Modules

- Authentication
- Dashboard
- Projects
- Tasks
- Team Management
- Notifications
- Activity Logs
- User Profile
- Settings

---

## Screenshots

### Home Page

![Home Page](screenshots/Home-page.png)

### Dashboard

![Dashboard](screenshots/Dashboard%20Page.png)

### Projects

![Projects](screenshots/Project%20Page.png)

### Tasks

![Tasks](screenshots/Tasks%20Page.png)

### Login

![Login](screenshots/Login%20Page.png)

---

## Future Improvements

- Real-time collaboration
- File attachments
- Calendar View
- Kanban Board
- Email Notifications
- Team Chat
- Mobile Optimization

---

## Deployment

The project is deployed on **Vercel**.

---

## Author

**Garv Arora**

GitHub: https://github.com/garv31

---

## License

This project is developed for learning purposes and internship submission.