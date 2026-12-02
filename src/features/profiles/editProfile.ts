import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase';

/** Fields an admin can change on a team profile. */
export type ProfileEdits = {
  first_names: string;
  last_name: string;
  pin: string;
  founders: boolean;
  qualifying: boolean;
  bio: string;
  /** In display order; the first is the main photo. */
  photos: string[];
};

export type PhotosResult = { uploaded: string[]; failed: number; cancelled: boolean; error?: string };

/** Wide enough to look sharp full-width on a phone, small enough to load quickly. */
const PHOTO_WIDTH = 1400;
const MAX_PICK = 10;

/** Square, matching the profile page's photo frame (iPhone's crop screen is always square). */
const CROP_ASPECT: [number, number] = [1, 1];

/**
 * Pick photos from the library (or files on a computer), shrink each to a sensible size,
 * upload them to the public "team-photos" bucket and return their addresses. With `crop`,
 * it's one photo at a time and the phone shows its crop-and-zoom screen first (the system
 * only offers that for a single photo). The profile itself only changes when the admin taps Save.
 */
export async function pickAndUploadPhotos(
  profileSlug: string,
  onProgress?: (done: number, total: number) => void,
  { crop = false }: { crop?: boolean } = {},
): Promise<PhotosResult> {
  if (!supabase) return { uploaded: [], failed: 0, cancelled: false, error: 'Not connected to the server.' };

  const picked = await ImagePicker.launchImageLibraryAsync(
    crop
      ? { mediaTypes: ['images'], allowsEditing: true, aspect: CROP_ASPECT, quality: 1 }
      : { mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_PICK, orderedSelection: true, quality: 1 },
  );
  if (picked.canceled || !picked.assets?.length) return { uploaded: [], failed: 0, cancelled: true };

  const uploaded: string[] = [];
  let failed = 0;
  let reason: string | undefined;
  for (const [i, asset] of picked.assets.entries()) {
    onProgress?.(i, picked.assets.length);
    const result = await uploadOne(profileSlug, asset, i);
    if ('url' in result) uploaded.push(result.url);
    else {
      failed++;
      reason ??= result.reason;
    }
  }
  onProgress?.(picked.assets.length, picked.assets.length);
  return { uploaded, failed, cancelled: false, error: failed ? reason : undefined };
}

type Upload = { url: string } | { reason: string };

async function uploadOne(profileSlug: string, asset: ImagePicker.ImagePickerAsset, n: number): Promise<Upload> {
  // A new name per upload, so phones never show a cached older photo.
  const path = `${profileSlug}/${Date.now()}-${n}.jpg`;
  let bytes: Uint8Array | null = null;
  let resizeError = '';
  try {
    // Small photos (screenshots, saved images) don't need shrinking; only ever scale down.
    const width = asset.width && asset.width < PHOTO_WIDTH ? asset.width : PHOTO_WIDTH;
    const rendered = await ImageManipulator.manipulate(asset.uri).resize({ width }).renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.82, format: SaveFormat.JPEG, base64: true });
    if (saved.base64) bytes = base64ToBytes(saved.base64);
  } catch (e) {
    resizeError = e instanceof Error ? e.message : String(e);
  }
  // Couldn't shrink it (some photo formats): send the file as it is when it's already a JPEG.
  if (!bytes && /jpe?g/i.test(asset.mimeType ?? asset.fileName ?? asset.uri)) {
    try {
      bytes = new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
    } catch {}
  }
  if (!bytes) return { reason: `Couldn\u2019t read that photo${resizeError ? ` (${resizeError})` : ''}. Try another copy, or a screenshot of it.` };
  const { error } = await supabase!.storage.from('team-photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) return { reason: `Upload failed: ${error.message}` };
  return { url: supabase!.storage.from('team-photos').getPublicUrl(path).data.publicUrl };
}

/** Save an admin's changes to a team profile. Everyone sees them the next time they open the app. */
export async function saveProfile(profileSlug: string, edits: ProfileEdits): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  // photo_url mirrors the main photo, for anything that shows a single picture.
  const row = { ...edits, photo_url: edits.photos[0] ?? null };
  const { data, error } = await supabase.from('team_profiles').update(row).eq('slug', profileSlug).select('slug');
  if (error) return error.message;
  if (!data?.length) return 'Only admins can edit profiles.';
  return null;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
