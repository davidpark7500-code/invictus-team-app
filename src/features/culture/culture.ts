import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { createVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * Invictus Culture: photos and videos from team events, grouped into albums (one per event).
 * Rows live in `culture_items`; files in the public "culture" bucket. Everyone signed in sees
 * published items; only admins can add or remove them (row-level security, migration 0018).
 */

export type CultureItem = {
  id: string;
  kind: 'photo' | 'video';
  url: string;
  thumb_url: string | null;
  storage_paths: string[];
  album: string;
  caption: string;
  width: number | null;
  height: number | null;
  taken_on: string | null;
  published: boolean;
  /** A member sent it and it's waiting for an admin (migration 0023). */
  pending?: boolean;
  created_by?: string | null;
  created_at: string;
  /** Who gave it a heart. */
  hearts?: string[];
};

export type Album = { name: string; items: CultureItem[] };

const CACHE_KEY = 'invictus.culture.v1';
const BUCKET = 'culture';
/** Sharp full screen on any phone, still quick to load. */
const PHOTO_WIDTH = 1600;
const THUMB_WIDTH = 720;
const MAX_PICK = 30;

/** Newest moments first. Items keep the order they were picked within an upload. */
function sortItems(items: CultureItem[]) {
  return [...items].sort((a, b) => {
    const da = a.taken_on ?? a.created_at.slice(0, 10);
    const db = b.taken_on ?? b.created_at.slice(0, 10);
    if (da !== db) return db.localeCompare(da);
    return a.created_at.localeCompare(b.created_at);
  });
}

/** Albums in the order of their newest item. */
export function groupAlbums(items: CultureItem[]): Album[] {
  const map = new Map<string, CultureItem[]>();
  for (const item of items) {
    const list = map.get(item.album) ?? [];
    list.push(item);
    map.set(item.album, list);
  }
  return [...map.entries()].map(([name, list]) => ({ name, items: list }));
}

/** Loads the gallery, showing the copy kept on this phone first. */
export function useCulture() {
  const [items, setItems] = useState<CultureItem[] | null>(supabase ? null : []);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase.from('culture_items').select('*, culture_reactions(user_id)');
    if (err) {
      setError('Couldn’t load the latest photos. Pull down to try again.');
      setItems((prev) => prev ?? []);
      return;
    }
    setError(null);
    const rows = (data ?? []) as (CultureItem & { culture_reactions?: { user_id: string }[] })[];
    const sorted = sortItems(rows.map(({ culture_reactions, ...item }) => ({ ...item, hearts: (culture_reactions ?? []).map((r) => r.user_id) })));
    setItems(sorted);
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(sorted)).catch(() => {});
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(CACHE_KEY)
      .then((raw) => {
        if (raw) setItems((prev) => prev ?? (JSON.parse(raw) as CultureItem[]));
      })
      .catch(() => {})
      .finally(load);
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { items, error, refreshing, refresh, reload: load };
}

/** Gives (or takes back) your heart on a post. Returns an error message, or null. */
export async function setHeart(itemId: string, on: boolean): Promise<string | null> {
  if (!supabase) return null;
  const userId = (await supabase.auth.getUser()).data.user?.id;
  if (!userId) return 'Sign in again to react.';
  const { error } = on
    ? await supabase.from('culture_reactions').insert({ item_id: itemId })
    : await supabase.from('culture_reactions').delete().eq('item_id', itemId).eq('user_id', userId);
  if (error && !/duplicate key/i.test(error.message)) return error.message;
  return null;
}

// ------------------------------------------------------------------ admin: adding

export type UploadResult = {
  added: number;
  failed: number;
  cancelled?: boolean;
  error?: string;
  tooBig?: number;
};

type Meta = { album: string; caption: string; taken_on: string | null };

/**
 * Pick photos and videos (several at once), upload each and add it to the album.
 * Photos are shrunk; videos go up as they are, with a still from their first second as the tile.
 */
export async function pickAndUpload(meta: Meta, onProgress?: (done: number, total: number) => void): Promise<UploadResult> {
  if (!supabase) return { added: 0, failed: 0, error: 'Not connected to the server.' };
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: MAX_PICK,
    orderedSelection: true,
    quality: 1,
    // Keep the original video rather than a re-encoded copy (faster, no quality loss).
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
  });
  if (picked.canceled || !picked.assets?.length) return { added: 0, failed: 0, cancelled: true };

  const { data: auth } = await supabase.auth.getSession();
  const token = auth.session?.access_token;
  if (!token) return { added: 0, failed: 0, error: 'Please sign in again.' };

  const folder = slugify(meta.album);
  const total = picked.assets.length;
  let added = 0;
  let failed = 0;
  let tooBig = 0;
  for (const [i, asset] of picked.assets.entries()) {
    onProgress?.(i, total);
    try {
      const stamp = `${Date.now()}-${i}`;
      const row =
        asset.type === 'video' ? await uploadVideo(asset, `${folder}/${stamp}`, token) : await uploadPhoto(asset.uri, `${folder}/${stamp}.jpg`);
      if (row === 'too-big') {
        tooBig++;
        continue;
      }
      const { error } = await supabase.from('culture_items').insert({ ...row, ...meta });
      if (error) throw error;
      added++;
    } catch {
      failed++;
    }
  }
  onProgress?.(total, total);
  return { added, failed, tooBig };
}

/** A video that's hosted elsewhere (a Dropbox link), so long talks don't need uploading. */
export async function addVideoLink(url: string, meta: Meta): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.from('culture_items').insert({ kind: 'video', url, ...meta });
  return error ? error.message : null;
}

type NewRow = Pick<CultureItem, 'kind' | 'url' | 'thumb_url' | 'storage_paths' | 'width' | 'height'>;

async function uploadPhoto(uri: string, path: string): Promise<NewRow> {
  const rendered = await ImageManipulator.manipulate(uri).resize({ width: PHOTO_WIDTH }).renderAsync();
  const saved = await rendered.saveAsync({
    compress: 0.84,
    format: SaveFormat.JPEG,
    base64: true,
  });
  if (!saved.base64) throw new Error('unreadable');
  const url = await putBytes(path, base64ToBytes(saved.base64), 'image/jpeg');
  return {
    kind: 'photo',
    url,
    thumb_url: null,
    storage_paths: [path],
    width: saved.width,
    height: saved.height,
  };
}

/** 500 MB, the bucket's limit. */
const MAX_VIDEO_BYTES = 524288000;

async function uploadVideo(asset: ImagePicker.ImagePickerAsset, base: string, token: string): Promise<NewRow | 'too-big'> {
  if (asset.fileSize && asset.fileSize > MAX_VIDEO_BYTES) return 'too-big';
  const isMov = (asset.mimeType ?? asset.fileName ?? asset.uri).toLowerCase().includes('quicktime') || /\.mov$/i.test(asset.fileName ?? asset.uri);
  const type = isMov ? 'video/quicktime' : 'video/mp4';
  const path = `${base}.${isMov ? 'mov' : 'mp4'}`;

  if (Platform.OS === 'web') {
    if (!asset.file) throw new Error('no file');
    const { error } = await supabase!.storage.from(BUCKET).upload(path, asset.file, { contentType: type, upsert: false });
    if (error) throw error;
  } else {
    // Streams the file from disk, so a long video never has to fit in memory.
    const { uploadAsync, FileSystemUploadType } = await import('expo-file-system/legacy');
    const res = await uploadAsync(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, asset.uri, {
      httpMethod: 'POST',
      uploadType: FileSystemUploadType.BINARY_CONTENT,
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
        'Content-Type': type,
        'x-upsert': 'false',
      },
    });
    if (res.status >= 300) throw new Error(`upload ${res.status}`);
  }
  const url = supabase!.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  // Best effort: a still for the tile. Without one the tile shows a play cover.
  let thumbUrl: string | null = null;
  const paths = [path];
  try {
    const thumbPath = `${base}-thumb.jpg`;
    // Never let a still hold up the upload: give up after 10 seconds.
    const bytes = await withTimeout(Platform.OS === 'web' ? webVideoStill(asset.file) : videoStill(asset.uri), 10000);
    if (bytes) {
      thumbUrl = await putBytes(thumbPath, bytes, 'image/jpeg');
      paths.push(thumbPath);
    }
  } catch {
    /* tile falls back to the play cover */
  }
  return {
    kind: 'video',
    url,
    thumb_url: thumbUrl,
    storage_paths: paths,
    width: asset.width || null,
    height: asset.height || null,
  };
}

async function videoStill(uri: string): Promise<Uint8Array | null> {
  const player = createVideoPlayer(uri);
  try {
    const [thumb] = await player.generateThumbnailsAsync([1]);
    if (!thumb) return null;
    const rendered = await ImageManipulator.manipulate(thumb).resize({ width: THUMB_WIDTH }).renderAsync();
    const saved = await rendered.saveAsync({
      compress: 0.8,
      format: SaveFormat.JPEG,
      base64: true,
    });
    return saved.base64 ? base64ToBytes(saved.base64) : null;
  } finally {
    player.release();
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([work, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/** On a computer: play the file silently in the page, seek to one second and draw that frame. */
async function webVideoStill(file?: File): Promise<Uint8Array | null> {
  if (!file) return null;
  const src = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = src;
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = reject;
    });
    video.currentTime = Math.min(1, (video.duration || 2) / 2);
    await new Promise((resolve) => (video.onseeked = resolve));
    const width = Math.min(THUMB_WIDTH, video.videoWidth);
    const height = Math.round((video.videoHeight * width) / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } finally {
    URL.revokeObjectURL(src);
  }
}

async function putBytes(path: string, bytes: Uint8Array, contentType: string): Promise<string> {
  const { error } = await supabase!.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: false });
  if (error) throw error;
  return supabase!.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// ------------------------------------------------------------------ members: sending photos

const MAX_SUBMIT = 10;

/**
 * A member sends photos for an album. They wait, unpublished, until an admin approves them
 * (Culture screen, "Waiting for review"); the admins get a notification (notify-content).
 */
export async function submitPhotos(
  meta: { album: string; caption: string },
  onProgress?: (done: number, total: number) => void,
): Promise<UploadResult> {
  if (!supabase) return { added: 0, failed: 0, error: 'Not connected to the server.' };
  const userId = (await supabase.auth.getUser()).data.user?.id;
  if (!userId) return { added: 0, failed: 0, error: 'Please sign in again.' };
  let picked: ImagePicker.ImagePickerResult;
  try {
    picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_SUBMIT,
      orderedSelection: true,
      quality: 1,
    });
  } catch {
    return { added: 0, failed: 0, error: 'Couldn\u2019t open your photos. Try again.' };
  }
  if (picked.canceled || !picked.assets?.length) return { added: 0, failed: 0, cancelled: true };

  const total = picked.assets.length;
  let added = 0;
  let failed = 0;
  for (const [i, asset] of picked.assets.entries()) {
    onProgress?.(i, total);
    try {
      const row = await uploadPhoto(asset.uri, `submissions/${userId}/${Date.now()}-${i}.jpg`);
      const { error } = await supabase
        .from('culture_items')
        .insert({ ...row, ...meta, taken_on: null, pending: true, published: false, created_by: userId });
      if (error) throw error;
      added++;
    } catch {
      failed++;
    }
  }
  onProgress?.(total, total);
  return { added, failed };
}

/** Admins: publish members' photos. */
export async function approveItems(ids: string[]): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { data, error } = await supabase.from('culture_items').update({ pending: false, published: true }).in('id', ids).select('id');
  if (error) return error.message;
  return data?.length ? null : 'Only admins can approve photos.';
}

// ------------------------------------------------------------------ admin: changing

export async function updateItem(
  id: string,
  fields: Partial<Pick<CultureItem, 'caption' | 'album' | 'taken_on' | 'published'>>,
): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { data, error } = await supabase.from('culture_items').update(fields).eq('id', id).select('id');
  if (error) return error.message;
  return data?.length ? null : 'Only admins can change this.';
}

/** Renames an album: moves every item in it. */
export async function renameAlbum(from: string, to: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { data, error } = await supabase.from('culture_items').update({ album: to }).eq('album', from).select('id');
  if (error) return error.message;
  return data?.length ? null : 'Only admins can rename albums.';
}

export async function deleteItem(item: CultureItem): Promise<string | null> {
  return deleteItems([item]);
}

/** Deletes several at once, with their files. */
export async function deleteItems(items: CultureItem[]): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  if (!items.length) return null;
  const { data, error } = await supabase
    .from('culture_items')
    .delete()
    .in(
      'id',
      items.map((i) => i.id),
    )
    .select('id');
  if (error) return error.message;
  if (!data?.length) return 'Only admins can delete these.';
  const paths = items.flatMap((i) => i.storage_paths);
  if (paths.length)
    supabase.storage
      .from(BUCKET)
      .remove(paths)
      .catch(() => {});
  return null;
}

/** Sets the same caption on several items (empty clears it). */
export async function setCaptions(ids: string[], caption: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { data, error } = await supabase.from('culture_items').update({ caption: caption.trim() }).in('id', ids).select('id');
  if (error) return error.message;
  return data?.length ? null : 'Only admins can change these.';
}

function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'moments'
  );
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
