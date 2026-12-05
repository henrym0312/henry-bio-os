import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AppShell } from '@/components/AppShell';
import { getShellStatus } from '@/lib/ui/telemetry-queries';
import { cn } from '@/lib/utils';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
});

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'HenryBioOS — Personal Biometric Telemetry Warehouse',
  description:
    'Personal biometric repository, telemetry warehouse, and cross-domain analytics platform.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const status = await getShellStatus();

  return (
    <html
      lang="en-GB"
      className={cn('dark', inter.variable, jetbrainsMono.variable)}
      style={{ colorScheme: 'dark' }}
    >
      <body className="min-h-screen bg-[#0a0a0a] text-[#f4f4f5] antialiased font-sans">
        <AppShell status={status}>{children}</AppShell>
      </body>
    </html>
  );
}
