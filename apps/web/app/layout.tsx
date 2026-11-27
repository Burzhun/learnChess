import type { Metadata } from 'next';
import './globals.css';
import '@xyflow/react/dist/style.css';
import { OfflineSupport } from '../components/offline-support';
import { PreferenceSync } from '../components/preference-sync';
import { AppShell } from '../components/app-shell';

export const metadata: Metadata = {
  title: 'Chess Coach',
  description:
    'Explore chess moves and understand their consequences. No account or API key required.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <AppShell>
          <OfflineSupport />
          <PreferenceSync />
          {children}
        </AppShell>
      </body>
    </html>
  );
}
