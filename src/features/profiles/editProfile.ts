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
  for (const [i, asset] of picked.assets.entries()) {
    onProgress?.(i, picked.assets.length);
    const url = await uploadOne(profileSlug, asset.uri, i);
    if (url) uploaded.push(url);
    else failed++;
  }
  onProgress?.(picked.assets.length, picked.assets.length);
  return { uploaded, failed, cancelled: false };
}

async function uploadOne(profileSlug: string, uri: string, n: number): Promise<string | null> {
  try {
    const rendered = await ImageManipulator.manipulate(uri).resize({ width: PHOTO_WIDTH }).renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.82, format: SaveFormat.JPEG, base64: true });
    if (!saved.base64) return null;
    // A new name per upload, so phones never show a cached older photo.
    const path = `${profileSlug}/${Date.now()}-${n}.jpg`;
    const { error } = await supabase!.storage
      .from('team-photos')
      .upload(path, base64ToBytes(saved.base64), { contentType: 'image/jpeg', upsert: false });
    if (error) return null;
    return supabase!.storage.from('team-photos').getPublicUrl(path).data.publicUrl;
  } catch {
    return null;
  }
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
