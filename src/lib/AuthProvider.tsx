import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { supabase, supabaseConfigured } from './supabase';

/**
 * Personal accounts. Sign-up needs the shared team code, which the database
 * checks (migration 0004), so outsiders can't create an account.
 * Couples share one account: "David & Samantha Park".
 */
export type SignUpInput = { fullName: string; email: string; password: string; teamCode: string };

/** Editors add and change events and resources, but an admin approves each change (migration 0026). */
export type Role = 'member' | 'editor' | 'admin';

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  role: Role;
  /** The signed-in person's Leaderboard photo; null when they have none, undefined while loading. */
  photoUrl: string | null | undefined;
  setPhotoUrl: (url: string | null) => void;
  /** No Supabase env configured: let everyone in on mock data. */
  demoMode: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (input: SignUpInput) => Promise<string | null>;
  /** Emails a reset code. Returns an error message, or null when sent. */
  requestPasswordReset: (email: string) => Promise<string | null>;
  /** Checks the emailed code and saves the new password, then signs in. Returns an error message, or null. */
  resetPassword: (input: { email: string; code: string; password: string }) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  // Role and photo as loaded for one user; anyone else (or signed out) is a member until theirs loads.
  const [loaded, setLoaded] = useState<{ userId: string; role: Role; photoUrl: string | null } | null>(null);
  const mine = loaded && loaded.userId === session?.user.id ? loaded : null;
  const role: Role = mine?.role ?? 'member';
  const photoUrl = mine ? mine.photoUrl : undefined;
  // While a password reset is in flight the code signs the person in before the new password is
  // saved; hold the session back until it is, so the sign-in screen stays up to show any error.
  const holdSession = useRef(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!holdSession.current) setSession(next);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const userId = session?.user.id;
    if (!supabase || !userId) return;
    supabase
      .from('profiles')
      .select('role, photo_url')
      .eq('id', userId)
      .single()
      .then(({ data }) =>
        setLoaded({
          userId,
          role: data?.role === 'admin' || data?.role === 'editor' ? data.role : 'member',
          photoUrl: (data?.photo_url as string | null) ?? null,
        }),
      );
  }, [session?.user.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      role,
      photoUrl,
      setPhotoUrl(url) {
        setLoaded((l) => (l ? { ...l, photoUrl: url } : l));
      },
      demoMode: !supabaseConfigured,
      async signIn(email, password) {
        if (!supabase) return 'Supabase is not configured.';
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        return error ? 'That email and password didn\u2019t match.' : null;
      },
      async signUp({ fullName, email, password, teamCode }) {
        if (!supabase) return 'Supabase is not configured.';
        const { error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: fullName.trim(), team_code: teamCode.trim() } },
        });
        if (!error) return null;
        // Supabase reports any refusal by the sign-up check as a generic database error; a wrong
        // team code is by far the likeliest (reserved test email domains are the only other one).
        if (/team code|database error saving new user/i.test(error.message)) return 'That team code isn\u2019t right. Ask your upline for it.';
        if (/cannot be used/i.test(error.message)) return 'That email address can\u2019t be used.';
        if (/registered|exists/i.test(error.message))
          return 'There\u2019s already an account with that email. If you use Pulse Board, sign in with the same email and password.';
        return error.message;
      },
      async requestPasswordReset(email) {
        if (!supabase) return 'Supabase is not configured.';
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
        if (!error) return null;
        if (error.status === 429 || /rate|security purposes/i.test(error.message)) return 'Too many tries. Wait a minute, then ask for a new code.';
        return 'Couldn\u2019t send the email. Check the address and try again.';
      },
      async resetPassword({ email, code, password }) {
        const db = supabase;
        if (!db) return 'Supabase is not configured.';
        holdSession.current = true;
        try {
          const { error } = await db.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.replace(/\s/g, ''), type: 'recovery' });
          if (error) return 'That code didn\u2019t work. Check the latest email, or ask for a new code.';
          const saved = await db.auth.updateUser({ password });
          // Choosing the same password as before is fine: they know it, so let them in.
          if (saved.error && !/different from the old/i.test(saved.error.message)) {
            await db.auth.signOut({ scope: 'local' });
            return 'Couldn\u2019t save the new password. Ask for a new code and try again.';
          }
          return null;
        } finally {
          holdSession.current = false;
          const { data } = await db.auth.getSession();
          setSession(data.session);
        }
      },
      async signOut() {
        await supabase?.auth.signOut();
      },
    }),
    [session, loading, role, photoUrl],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
