import { supabase } from '@/lib/supabase';

import type { ProfileEdits } from '@/features/profiles/editProfile';

import type { EventRow, ResourceRow } from './adminContent';

/**
 * Editors (a second tier of admin, migration 0026) use the same Add / Edit screens as admins,
 * but their saves land here for an admin to approve before the team sees anything.
 * Approving copies the fields into events / resources / team_profiles on the server
 * (approve_submission). Profile changes came later (migration 0030).
 */

export type SubmissionKind = 'event' | 'resource' | 'profile';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export type Submission = {
  id: string;
  kind: SubmissionKind;
  target_id: string | null;
  data: Record<string, unknown>;
  title: string;
  submitted_by: string;
  status: SubmissionStatus;
  note: string | null;
  created_at: string;
  decided_at: string | null;
  /** Filled in by loadSubmissions. */
  name?: string;
  /** For changes to something that exists: its fields now, to show what would change. */
  current?: Record<string, unknown> | null;
};

export async function submitEvent(row: EventRow): Promise<string | null> {
  const { id, ...fields } = row;
  return send('event', id ?? null, fields, fields.title);
}

export async function submitResource(row: ResourceRow): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { id, ...fields } = row;
  if (!id) {
    // New resources go to the end of their section, as when an admin adds one.
    const { data: last } = await supabase
      .from('resources')
      .select('sort_order')
      .eq('section', fields.section)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    fields.sort_order = ((last?.sort_order as number | undefined) ?? 0) + 1;
  }
  return send('resource', id ?? null, fields, fields.title);
}

/** An editor's changes to a team profile (names, pin, bio, photos). New photos are already uploaded. */
export async function submitProfile(profileSlug: string, edits: ProfileEdits): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  // The app knows a profile by its slug; the server approves against its id.
  const { data: target } = await supabase.from('team_profiles').select('id').eq('slug', profileSlug).maybeSingle();
  if (!target) return 'Couldn’t find that profile. Check your connection and try again.';
  return send('profile', target.id as string, { ...edits, photo_url: edits.photos[0] ?? null }, `${edits.first_names} ${edits.last_name}`);
}

async function send(kind: SubmissionKind, targetId: string | null, data: object, title: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.from('content_submissions').insert({ kind, target_id: targetId, data, title });
  return error ? 'Couldn’t send it for approval. Check your connection and try again.' : null;
}

/** Admins see everyone's; editors see their own. Newest first, pending before decided. */
export async function loadSubmissions(): Promise<Submission[]> {
  if (!supabase) return [];
  const { data } = await supabase.from('content_submissions').select('*').order('created_at', { ascending: false }).limit(100);
  const rows = (data ?? []) as Submission[];
  const people = [...new Set(rows.map((r) => r.submitted_by))];
  const events = rows.filter((r) => r.kind === 'event' && r.target_id && r.status === 'pending').map((r) => r.target_id!);
  const resources = rows.filter((r) => r.kind === 'resource' && r.target_id && r.status === 'pending').map((r) => r.target_id!);
  const teamProfiles = rows.filter((r) => r.kind === 'profile' && r.target_id && r.status === 'pending').map((r) => r.target_id!);
  const [names, ev, res, team] = await Promise.all([
    people.length ? supabase.from('profiles').select('id, full_name').in('id', people) : Promise.resolve({ data: [] }),
    events.length ? supabase.from('events').select('*').in('id', events) : Promise.resolve({ data: [] }),
    resources.length ? supabase.from('resources').select('*').in('id', resources) : Promise.resolve({ data: [] }),
    teamProfiles.length ? supabase.from('team_profiles').select('*').in('id', teamProfiles) : Promise.resolve({ data: [] }),
  ]);
  const nameOf = new Map(((names.data ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const current = new Map(
    [ev, res, team].flatMap((q) => (q.data ?? []) as { id: string }[]).map((r) => [r.id, r]),
  );
  return rows
    .map((r) => ({
      ...r,
      name: nameOf.get(r.submitted_by),
      current: r.target_id ? ((current.get(r.target_id) as Record<string, unknown>) ?? null) : null,
    }))
    .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
}

export async function countPendingSubmissions(): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase.from('content_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  return count ?? 0;
}

export async function approveSubmission(id: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.rpc('approve_submission', { p_id: id });
  return error ? error.message : null;
}

export async function rejectSubmission(id: string, note: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.rpc('reject_submission', { p_id: id, p_note: note });
  return error ? error.message : null;
}

/** Editors take back their own while it's still pending. */
export async function withdrawSubmission(id: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.from('content_submissions').delete().eq('id', id);
  return error ? error.message : null;
}

// ---------------------------------------------------------------- app users

export type UserRole = 'member' | 'editor' | 'admin';

export type AppUser = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  photo_url: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  total_sales: number;
};

/** Admins: everyone with an account (admin_list_users, migration 0027). Null if it couldn't load. */
export async function loadUsers(): Promise<AppUser[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_list_users');
  if (error) return null;
  return (data ?? []) as AppUser[];
}

/** How many people have an account (everyone signed in can count profiles). */
export async function countUsers(): Promise<number> {
  if (!supabase) return 0;
  const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true });
  return count ?? 0;
}

/** Admins: set someone's role. The server stops you changing your own or removing the last admin. */
export async function setUserRole(id: string, role: UserRole): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.rpc('admin_set_role', { p_user: id, p_role: role });
  return error ? error.message : null;
}

/**
 * Admins: delete someone's account for good (admin_remove_member, migration 0004). Their profile,
 * sales, kudos and devices go with it; another admin has to be made a member first.
 * Their profile photos are removed from storage first (migration 0031 lets admins do that).
 */
export async function removeUser(id: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { data: files } = await supabase.storage.from('avatars').list(id);
  if (files?.length) await supabase.storage.from('avatars').remove(files.map((f) => `${id}/${f.name}`));
  const { error } = await supabase.rpc('admin_remove_member', { p_user: id });
  if (!error) return null;
  return /network|fetch/i.test(error.message) ? 'No connection. Try again in a moment.' : error.message;
}

// ---------------------------------------------------------------- showing a change

const LABELS: Record<string, string> = {
  title: 'Title',
  type: 'Type',
  event_date: 'Date',
  starts_at: 'Starts',
  ends_at: 'Ends',
  venue: 'Venue',
  city: 'City',
  is_virtual: 'Virtual',
  registration_url: 'Registration link',
  recording_url: 'Recording link',
  description: 'Description',
  published: 'Published',
  section: 'Section',
  kind: 'Kind',
  url: 'Link',
  storage_path: 'File',
  speaker: 'Speaker',
  first_names: 'First names',
  last_name: 'Last name',
  pin: 'Pin',
  bio: 'Bio',
  photos: 'Photos',
};

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '(empty)';
  if (Array.isArray(value)) return value.length ? `${value.length} photo${value.length === 1 ? '' : 's'}` : 'No photos';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    return new Date(text).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  return text;
}

export type ChangeLine = { label: string; from?: string; to: string; photos?: string[] };

/** The lines to show an admin: every field for something new, only what changes otherwise. */
export function describeSubmission(s: Submission): ChangeLine[] {
  const keys = Object.keys(LABELS).filter((k) => k in s.data && k !== 'sort_order');
  // `from` is left out for something new; photos also carry the new list, for thumbnails.
  const line = (k: string, from?: unknown): ChangeLine => {
    const to = s.data[k];
    const base = from === undefined ? { label: LABELS[k] } : { label: LABELS[k], from: show(from) };
    if (k === 'photos' && Array.isArray(to)) {
      const before = Array.isArray(from) ? (from as string[]) : null;
      return { ...base, to: photoChange(to as string[], before), photos: to as string[] };
    }
    return { ...base, to: show(to) };
  };
  if (!s.target_id || !s.current)
    return keys.filter((k) => s.data[k] !== null && s.data[k] !== '').map((k) => line(k));
  const changed = (k: string) =>
    k === 'photos'
      ? JSON.stringify(s.data[k] ?? []) !== JSON.stringify(s.current![k] ?? [])
      : show(s.data[k]) !== show(s.current![k]);
  return keys.filter(changed).map((k) => line(k, s.current![k] ?? null));
}

/** "3 photos: 1 new, 1 removed", or what changed when it's the same photos. */
function photoChange(next: string[], before?: string[] | null): string {
  const count = show(next);
  if (!before) return count;
  const added = next.filter((u) => !before.includes(u)).length;
  const removed = before.filter((u) => !next.includes(u)).length;
  const parts = [added && `${added} new`, removed && `${removed} removed`].filter(Boolean);
  if (parts.length) return `${count}: ${parts.join(', ')}`;
  return next[0] !== before[0] ? `${count}: new main photo` : `${count}: new order`;
}
