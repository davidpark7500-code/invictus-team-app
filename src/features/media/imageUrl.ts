/** True when a link points at a picture (a screenshot, flyer, graphic), judged by its file name. */
export function isImageUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    return /\.(png|jpe?g|webp|gif|heic)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}
