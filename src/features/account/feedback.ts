import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * Feedback and ideas from the team (Account > Feedback & ideas, migration 0024). Everyone sends;
 * admins read them all and mark them done.
 */

export type FeedbackKind = 'idea' | 'problem' | 'other';

export type FeedbackItem = {
  id: string;
  user_id: string;
  kind: FeedbackKind;
  message: string;
  platform: string | null;
  app_version: string | null;
  status: 'new' | 'done';
  created_at: string;
  name?: string;
};

export const KIND_LABEL: Record<FeedbackKind, string> = {
  idea: 'Idea',
  problem: 'Something’s not working',
  other: 'Other',
};

export async function sendFeedback(kind: FeedbackKind, message: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const text = message.trim();
  if (!text) return 'Write something first.';
  const platform =
    Platform.OS === 'web'
      ? `web · ${typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : ''}`
      : `${Platform.OS} ${Platform.Version}`;
  const { error } = await supabase.from('feedback').insert({
    kind,
    message: text.slice(0, 4000),
    platform,
    app_version: Constants.expoConfig?.version ?? null,
  });
  return error ? 'Couldn’t send it. Check your connection and try again.' : null;
}

/** Admins: everything sent, newest first, with the sender's name. */
export async function loadFeedback(): Promise<FeedbackItem[]> {
  if (!supabase) return [];
  const { data } = await supabase.from('feedback').select('*').order('created_at', { ascending: false }).limit(200);
  const rows = (data ?? []) as FeedbackItem[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  if (!ids.length) return rows;
  const { data: people } = await supabase.from('profiles').select('id, full_name').in('id', ids);
  const names = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  return rows.map((r) => ({ ...r, name: names.get(r.user_id) }));
}

/** Admins: how many haven't been marked done. */
export async function countNewFeedback(): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('status', 'new');
  return count ?? 0;
}

export async function setFeedbackStatus(id: string, status: 'new' | 'done'): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.from('feedback').update({ status }).eq('id', id);
  return error ? error.message : null;
}
