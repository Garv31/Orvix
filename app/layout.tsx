import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { ThemeProvider } from '@/components/theme-provider';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Orvix — Build. Scale. Secure.',
  description:
    'Multi-tenant SaaS platform for project & task management with real-time collaboration, role-based access, and powerful analytics.',
  openGraph: {
    title: 'Orvix — Build. Scale. Secure.',
    description:
      'Multi-tenant SaaS platform for project & task management with real-time collaboration.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
