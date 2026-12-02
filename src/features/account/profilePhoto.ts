import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { CropRect, CropSource } from '@/components/media/SquareCropper';
import { supabase } from '@/lib/supabase';

/**
 * Your own photo: the one beside your name on the Leaderboard and on the account button.
 * It lives in the public "avatars" bucket under your user id (only you can write there) and
 * its address is saved on your row in `profiles`, which the Leaderboard reads.
 */

/** Small: it's only ever shown as a circle, at most about 100 points wide. */
const SIZE = 600;

export type PhotoResult = { url?: string; cancelled?: boolean; error?: string };

/**
 * Pick a photo, crop it square in our own crop screen (`cropSquare`, from useSquareCrop), upload
 * it and make it your profile photo. iPhone's built-in crop screen isn't used: its older picker
 * can't open photos kept only in iCloud.
 */
export async function chooseProfilePhoto(userId: string, cropSquare?: (source: CropSource) => Promise<CropRect | null>): Promise<PhotoResult> {
  if (!supabase) return { error: 'Not connected to the server.' };
  let picked: ImagePicker.ImagePickerResult;
  try {
    picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  } catch {
    return { error: 'That photo couldn\u2019t be opened. Try another one.' };
  }
  if (picked.canceled || !picked.assets?.[0]) return { cancelled: true };

  try {
    const asset = picked.assets[0];
    let rect: CropRect | null = null;
    if (cropSquare && asset.width && asset.height) {
      rect = await cropSquare({ uri: asset.uri, width: asset.width, height: asset.height });
      if (!rect) return { cancelled: true };
    } else if (asset.width && asset.height && asset.width !== asset.height) {
      // No crop screen: take the centre square.
      const side = Math.min(asset.width, asset.height);
      rect = { originX: (asset.width - side) / 2, originY: (asset.height - side) / 2, width: side, height: side };
    }
    let edit = ImageManipulator.manipulate(asset.uri);
    if (rect) edit = edit.crop(rect);
    const rendered = await edit.resize({ width: SIZE, height: SIZE }).renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.82, format: SaveFormat.JPEG, base64: true });
    if (!saved.base64) return { error: 'That photo couldn’t be read. Try another one.' };

    // A new name each time, so no phone shows a cached older photo.
    const path = `${userId}/${Date.now()}.jpg`;
    const up = await supabase.storage.from('avatars').upload(path, base64ToBytes(saved.base64), { contentType: 'image/jpeg', upsert: false });
    if (up.error) return { error: up.error.message };
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;

    const { error } = await supabase.from('profiles').update({ photo_url: url }).eq('id', userId);
    if (error) return { error: error.message };
    removeOldPhotos(userId, path);
    return { url };
  } catch {
    return { error: 'That photo couldn’t be uploaded. Try again.' };
  }
}

/** Back to initials. */
export async function removeProfilePhoto(userId: string): Promise<string | null> {
  if (!supabase) return 'Not connected to the server.';
  const { error } = await supabase.from('profiles').update({ photo_url: null }).eq('id', userId);
  if (error) return error.message;
  removeOldPhotos(userId);
  return null;
}

/** Tidy up earlier uploads in your folder (best effort; nothing depends on it). */
function removeOldPhotos(userId: string, keep?: string) {
  supabase!.storage
    .from('avatars')
    .list(userId)
    .then(({ data }) => {
      const old = (data ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== keep);
      if (old.length) supabase!.storage.from('avatars').remove(old);
    })
    .catch(() => {});
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
