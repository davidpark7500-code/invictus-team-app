import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { parseSectionOrder, SECTION_ORDER_KEY } from '@/data/content';
import type { EventType, ResourceKind } from '@/data/types';
import { supabase } from '@/lib/supabase';

/**
 * Admin editing of events and resources from inside the app. Row-level security already
 * limits writes to admins (`events: admins write`, `resources: admins write`), so these
 * calls fail for anyone else. Everyone sees saved changes the next time the app refreshes.
 */

export type EventRow = {
  id?: string;
  title: string;
  type: EventType;
  event_date: string;
  starts_at: string | null;
  ends_at: string | null;
  venue: string;
  city: string;
  is_virtual: boolean;
  registration_url: string | null;
  recording_url: string | null;
  description: string;
  published: boolean;
};

export type ResourceRow = {
  id?: string;
  title: string;
  section: string;
  kind: ResourceKind;
  url: string | null;
  storage_path: string | null;
  speaker: string | null;
  published: boolean;
  sort_order?: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The app links to an item by its slug when it has one, else by its id. */
const keyColumn = (key: string) => (UUID.test(key) ? 'id' : 'slug');

export async function loadEvent(key: string): Promise<EventRow | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('events').select('*').eq(keyColumn(key), key).maybeSingle();
  return (data as EventRow | null) ?? null;
}

export async function loadResource(key: string): Promise<ResourceRow | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('resources').select('*').eq(keyColumn(key), key).maybeSingle();
  return (data as ResourceRow | null) ?? null;
}

/** Insert (no id) or update; returns an error message or null. */
export async function saveEvent(row: EventRow): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { id, ...fields } = row;
  const { data, error } = id
    ? await supabase.from('events').update(fields).eq('id', id).select('id')
    : await supabase.from('events').insert(fields).select('id');
  if (error) return error.message;
  if (!data?.length) return 'Only admins can change events.';
  return null;
}

export async function saveResource(row: ResourceRow): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { id, ...fields } = row;
  if (!id) {
    // New resources go to the end of their section.
    const { data: last } = await supabase
      .from('resources')
      .select('sort_order')
      .eq('section', fields.section)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    fields.sort_order = ((last?.sort_order as number | undefined) ?? 0) + 1;
  }
  const { data, error } = id
    ? await supabase.from('resources').update(fields).eq('id', id).select('id')
    : await supabase.from('resources').insert(fields).select('id');
  if (error) return error.message;
  if (!data?.length) return 'Only admins can change resources.';
  return null;
}

// ---------------------------------------------------------------- order

export type OrderItem = { id: string; title: string; section: string; published: boolean; sort_order: number };
export type OrderSection = { name: string; items: OrderItem[] };

/** Every resource, hidden ones too, grouped into sections in the order the Resources tab shows them. */
export async function loadResourceOrder(): Promise<OrderSection[] | string> {
  if (!supabase) return 'Not connected to the server.';
  const [res, txt] = await Promise.all([
    supabase.from('resources').select('id, title, section, published, sort_order').order('sort_order').order('title'),
    supabase.from('app_text').select('value').eq('key', SECTION_ORDER_KEY).maybeSingle(),
  ]);
  if (res.error) return res.error.message;
  const rows = (res.data ?? []) as OrderItem[];
  const saved = parseSectionOrder((txt.data as { value: string } | null)?.value);
  const present = [...new Set(rows.map((r) => r.section))];
  // Saved order first (only sections that still exist, plus Quick Links, which always shows), then any new ones.
  const names = [
    ...saved.filter((s) => present.includes(s) || s === QUICK_LINKS),
    ...present.filter((s) => !saved.includes(s)),
  ];
  if (!names.includes(QUICK_LINKS)) names.unshift(QUICK_LINKS);
  return names.map((name) => ({ name, items: rows.filter((r) => r.section === name) }));
}

/**
 * Saves the order on screen: section order into app_text, and 1, 2, 3… as each resource's
 * sort_order within its section (only rows whose number changes are written).
 * Returns the order as now saved, or an error message.
 */
export async function saveResourceOrder(sections: OrderSection[], savedSectionNames: string[]): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const db = supabase;
  const names = sections.map((s) => s.name);
  const writes: PromiseLike<{ error: { message: string } | null; data: unknown[] | null }>[] = [];
  if (names.join('\n') !== savedSectionNames.join('\n')) {
    writes.push(
      db
        .from('app_text')
        .upsert({ key: SECTION_ORDER_KEY, value: names.join('\n'), updated_at: new Date().toISOString() })
        .select('key'),
    );
  }
  for (const section of sections) {
    section.items.forEach((item, i) => {
      if (item.sort_order !== i + 1) {
        writes.push(db.from('resources').update({ sort_order: i + 1 }).eq('id', item.id).select('id'));
      }
    });
  }
  const results = await Promise.all(writes);
  const failed = results.find((r) => r.error);
  if (failed?.error) return failed.error.message;
  if (results.some((r) => !r.data?.length)) return 'Only admins can change the order.';
  return null;
}

const QUICK_LINKS = 'Quick Links';

export async function deleteRow(table: 'events' | 'resources', id: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { data, error } = await supabase.from(table).delete().eq('id', id).select('id');
  if (error) return error.message;
  if (!data?.length) return 'Only admins can delete this.';
  return null;
}

// ---------------------------------------------------------------- dates and times

/** "2026-12-04" -> "12/4/2026" for the form. */
export function toFormDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return y && m && d ? `${m}/${d}/${y}` : '';
}

/** Accepts "12/4/2026", "12/4/26" or "2026-12-04"; returns "2026-12-04" or null. */
export function parseFormDate(text: string): string | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (us) [m, d, y] = [Number(us[1]), Number(us[2]), Number(us[3].length === 2 ? `20${us[3]}` : us[3])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** A stored start or end time -> "7:00 PM" in this phone's time zone. */
export function toFormTime(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/**
 * "7pm", "7:30 PM" or "19:30" on the event's date, in this phone's time zone, as a stored
 * timestamp. Empty means no time ("Time TBD"). Returns undefined when it can't be read.
 */
export function parseFormTime(text: string, ymd: string): string | null | undefined {
  const t = text.trim().toLowerCase().replace(/\./g, '');
  if (!t) return null;
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/.exec(t);
  if (!m) return undefined;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const half = m[3]?.[0];
  if (minute > 59 || hour > 23 || (half && (hour < 1 || hour > 12))) return undefined;
  if (half === 'p' && hour < 12) hour += 12;
  if (half === 'a' && hour === 12) hour = 0;
  const [y, mo, d] = ymd.split('-').map(Number);
  return new Date(y, mo - 1, d, hour, minute).toISOString();
}

// ---------------------------------------------------------------- resource images

/** Sharp enough to read small type on a schedule graphic when zoomed in. */
const RESOURCE_IMAGE_MAX_WIDTH = 2400;

export type ResourceImageResult = { path?: string; previewUri?: string; cancelled?: boolean; error?: string };

/**
 * Pick one picture (a schedule graphic, a flyer) and upload it to the private "resources"
 * bucket, which only signed-in team members can read. Returns its storage path; the resource
 * points at it through `storage_path`, like a stored PDF. PNGs stay PNG so text stays crisp.
 */
export async function pickAndUploadResourceImage(): Promise<ResourceImageResult> {
  if (!supabase) return { error: 'Not connected to the server.' };
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (picked.canceled || !picked.assets?.[0]) return { cancelled: true };
  const asset = picked.assets[0];
  try {
    const png = (asset.mimeType ?? asset.fileName ?? asset.uri).toLowerCase().includes('png');
    let edit = ImageManipulator.manipulate(asset.uri);
    if (asset.width > RESOURCE_IMAGE_MAX_WIDTH) edit = edit.resize({ width: RESOURCE_IMAGE_MAX_WIDTH });
    const rendered = await edit.renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.9, format: png ? SaveFormat.PNG : SaveFormat.JPEG, base64: true });
    if (!saved.base64) return { error: 'That image couldn’t be read. Try another one.' };
    const path = `images/${Date.now()}.${png ? 'png' : 'jpg'}`;
    const { error } = await supabase.storage
      .from('resources')
      .upload(path, base64ToBytes(saved.base64), { contentType: png ? 'image/png' : 'image/jpeg', upsert: false });
    if (error) return { error: error.message };
    return { path, previewUri: saved.uri };
  } catch {
    return { error: 'That image couldn’t be uploaded. Try again.' };
  }
}

/** Best effort: remove a replaced file from the private bucket. */
export function removeResourceFile(path: string) {
  supabase?.storage
    .from('resources')
    .remove([path])
    .catch(() => {});
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
