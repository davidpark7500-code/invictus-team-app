import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

import { supabase, supabaseConfigured } from './supabase';

/**
 * Personal accounts. Sign-up needs the shared team code, which the database
 * checks (migration 0004), so outsiders can't create an account.
 * Couples share one account: "David & Samantha Park".
 */
export type SignUpInput = { fullName: string; email: string; password: string; teamCode: string };

export type Role = 'member' | 'admin';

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

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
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
        setLoaded({ userId, role: data?.role === 'admin' ? 'admin' : 'member', photoUrl: (data?.photo_url as string | null) ?? null }),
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
        if (/registered|exists/i.test(error.message)) return 'There\u2019s already an account with that email. If you use Pulse Board, sign in with the same email and password.';
        return error.message;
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
