'use client';
import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { credentialsSchema, sessionSchema } from '@chess-coach/contracts';
import { communityRequest, useCommunitySession } from '../features/community';
import { Button } from './ui/button';
import { Icon } from './ui/icon';

export function Account({ mode = 'login' }: { mode?: 'login' | 'register' }) {
  const { session, setSession, loaded, error, setError, reload } =
    useCommunitySession();
  const router = useRouter();
  const id = useId();
  const confirmation = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const register = mode === 'register';
  return (
    <main className="auth-page">
      <section
        className="auth-card"
        aria-labelledby={`${id}-title`}
        aria-busy={busy || !loaded}
      >
        <div className="auth-mark">
          <Icon name="knight" />
        </div>
        {session.user ? (
          <>
            <p className="eyebrow">Your account</p>
            <h1 id={`${id}-title`}>Welcome, {session.user.username}</h1>
            <h2 className="auth-identity">
              Signed in as {session.user.username}
            </h2>
            <p className="auth-intro">
              You&apos;re ready to play and learn with friends.
            </p>
            {formError && (
              <p className="auth-error" role="alert">
                {formError}
              </p>
            )}
            <div className="auth-account-actions">
              <Button asChild variant="default" icon="users">
                <Link href="/friends">Open friends and games</Link>
              </Button>
              <Button asChild icon="play">
                <Link href="/play">Play Stockfish</Link>
              </Button>
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setFormError('');
                  try {
                    await communityRequest('logout', {}, session.csrf);
                    setSession({ user: null, csrf: null });
                    setShowPassword(false);
                    setError('');
                    router.replace('/login');
                  } catch (error) {
                    setFormError(
                      error instanceof Error ? error.message : 'Logout failed',
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Logging out…' : 'Log out'}
              </Button>
            </div>
          </>
        ) : (
          <>
            <h1 id={`${id}-title`}>
              {register ? 'Create your account' : 'Welcome back'}
            </h1>
            <p className="auth-intro">
              {register
                ? 'Find your friends. Play and improve together.'
                : 'Log in to play chess with your friends.'}
            </p>
            <nav className="auth-switch" aria-label="Account access">
              <Link href="/login" aria-current={!register ? 'page' : undefined}>
                Log in
              </Link>
              <Link
                href="/register"
                aria-current={register ? 'page' : undefined}
              >
                Create account
              </Link>
            </nav>
            {!loaded && (
              <p role="status" className="subtle">
                Checking session…
              </p>
            )}
            {error && (
              <div className="auth-error" role="alert">
                <p>{error}</p>
                <Button disabled={busy} onClick={() => void reload()}>
                  Retry account connection
                </Button>
              </div>
            )}
            <form
              className="auth-form"
              aria-label={register ? 'Create account' : 'Log in'}
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy || !loaded) return;
                const form = event.currentTarget;
                const data = new FormData(form);
                setFormError('');
                setMismatch(false);
                const credentials = credentialsSchema.safeParse({
                  username: data.get('username'),
                  password: data.get('password'),
                });
                if (!credentials.success) {
                  setFormError(
                    'Check your username and password requirements.',
                  );
                  return;
                }
                if (
                  register &&
                  data.get('confirmPassword') !== credentials.data.password
                ) {
                  setMismatch(true);
                  setFormError(
                    'Passwords do not match. Enter the same password again.',
                  );
                  confirmation.current?.focus();
                  return;
                }
                setBusy(true);
                try {
                  const next = sessionSchema.parse(
                    await communityRequest(mode, credentials.data),
                  );
                  if (!next.user || !next.csrf)
                    throw new Error('Could not sign in. Please try again.');
                  setSession(next);
                  setError('');
                  form.reset();
                  setShowPassword(false);
                  router.replace('/account');
                } catch (error) {
                  setFormError(
                    error instanceof Error
                      ? error.message
                      : 'Could not sign in. Please try again.',
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset disabled={busy || !loaded}>
                <div className="auth-field">
                  <label htmlFor={`${id}-username`}>Username</label>
                  <input
                    id={`${id}-username`}
                    name="username"
                    required
                    pattern="[A-Za-z0-9_]{3,24}"
                    minLength={3}
                    maxLength={24}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={
                      register ? 'Choose a username' : 'Your username'
                    }
                    aria-describedby={
                      register ? `${id}-username-help` : undefined
                    }
                  />
                  {register && (
                    <p id={`${id}-username-help`} className="auth-hint">
                      3–24 letters, numbers or underscores. Visible to other
                      players.
                    </p>
                  )}
                </div>
                <div className="auth-field">
                  <div className="auth-password-label">
                    <label htmlFor={`${id}-password`}>Password</label>
                    <button
                      className="auth-password-toggle"
                      type="button"
                      aria-pressed={showPassword}
                      aria-controls={`${id}-password${register ? ` ${id}-confirm` : ''}`}
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      <Icon name="eye" />
                      {showPassword ? 'Hide password' : 'Show password'}
                    </button>
                  </div>
                  <input
                    id={`${id}-password`}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete={
                      register ? 'new-password' : 'current-password'
                    }
                    placeholder={
                      register ? 'Create a password' : 'Your password'
                    }
                    aria-describedby={
                      register ? `${id}-password-help` : undefined
                    }
                  />
                  {register && (
                    <p id={`${id}-password-help`} className="auth-hint">
                      Use 10–128 characters.
                    </p>
                  )}
                </div>
                {register && (
                  <div className="auth-field">
                    <label htmlFor={`${id}-confirm`}>Confirm password</label>
                    <input
                      ref={confirmation}
                      id={`${id}-confirm`}
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      maxLength={128}
                      autoComplete="new-password"
                      placeholder="Enter your password again"
                      aria-invalid={mismatch || undefined}
                      aria-describedby={mismatch ? `${id}-error` : undefined}
                      onChange={() => {
                        if (mismatch) {
                          setMismatch(false);
                          setFormError('');
                        }
                      }}
                    />
                  </div>
                )}
                {formError && (
                  <p id={`${id}-error`} className="auth-error" role="alert">
                    {formError}
                  </p>
                )}
                <Button
                  type="submit"
                  variant="default"
                  icon="forward"
                  className="auth-submit"
                >
                  {busy
                    ? register
                      ? 'Creating account…'
                      : 'Logging in…'
                    : register
                      ? 'Create account'
                      : 'Log in'}
                </Button>
              </fieldset>
            </form>
            <p className="auth-alternative">
              {register ? 'Already have an account? ' : 'New to Chess Coach? '}
              <Link href={register ? '/login' : '/register'}>
                {register ? 'Log in' : 'Sign up'}
              </Link>
            </p>
            {register && (
              <p className="auth-hint auth-recovery">
                Keep your password safe. Password recovery isn&apos;t available
                yet.
              </p>
            )}
          </>
        )}
      </section>
      <div className="auth-guest">
        <p>Just here to practice? No account needed.</p>
        <Link href="/play">Local Stockfish play</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/analysis">Study a position</Link>
      </div>
    </main>
  );
}
