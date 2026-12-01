import type { IconName } from '@/components/ui/Icon';
import type { ResourceKind } from '@/data/types';
import { isImageUrl } from '@/features/media/imageUrl';

export const KIND_ICON: Record<ResourceKind, IconName> = { pdf: 'pdf', audio: 'audio', video: 'video', link: 'globe' };
export const KIND_LABEL: Record<ResourceKind, string> = { pdf: 'PDF', audio: 'Audio', video: 'Video', link: 'Web link' };

/** Icon and label for a resource row: a link to a picture shows as an image, whatever kind it was saved as. */
export function rowKind(r: { kind: ResourceKind; url?: string | null }): { icon: IconName; label: string } {
  if (isImageUrl(r.url)) return { icon: 'photo', label: 'Image' };
  return { icon: KIND_ICON[r.kind], label: KIND_LABEL[r.kind] };
}
