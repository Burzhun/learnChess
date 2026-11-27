'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './ui/icon';
import { PageTheme } from './page-theme';

const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: '/analysis', label: 'Study', icon: 'book' },
  { href: '/play', label: 'Play Stockfish', icon: 'play' },
  { href: '/friends', label: 'Friends', icon: 'users' },
  { href: '/account', label: 'Account', icon: 'user' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Chess Coach home">
          <Icon name="knight" />
          <span>Chess Coach</span>
        </Link>
        <span className="header-note">
          <span className="local-dot" />
          Your next move, understood.
        </span>
        <PageTheme />
      </header>
      <nav className="navigation-rail" aria-label="Main navigation">
        {navigation.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={
              pathname === item.href ||
              (item.href === '/account' &&
                (pathname === '/login' || pathname === '/register'))
                ? 'page'
                : undefined
            }
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
      <div className="app-content" id="main-content" tabIndex={-1}>
        {children}
        <footer>
          <span>Chess Coach · Built for curiosity.</span>
          <Link href="/privacy">Privacy, use & notices</Link>
        </footer>
      </div>
    </>
  );
}
