import { useRouter } from 'expo-router';

import { Icon } from '@/components/ui/Icon';
import type { Resource } from '@/data/types';
import { openInBrowser } from '@/features/media/openDocument';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';

import { opensDirectly } from './kinds';

/**
 * What tapping a resource row does. A web link opens in the person's own browser app straight away (no detail page
 * with a second "Open link" tap); its row shows an arrow out instead of a chevron. Everything else
 * (PDFs, video, audio, pictures) opens its page in the app. Admins long-press a web link to reach
 * its page and Edit.
 */
export function useResourceRow() {
  const router = useRouter();
  const { role } = useAuth();
  const { colors } = useTheme();

  return (r: Resource, opts?: { withAnchor?: boolean }) => {
    const details = () => router.push(`/resources/${r.id}`, opts?.withAnchor ? { withAnchor: true } : undefined);
    if (!opensDirectly(r)) return { onPress: details };
    return {
      onPress: () => openInBrowser(r.url),
      onLongPress: role === 'admin' || role === 'editor' ? details : undefined,
      trailing: <Icon name="external" size={14} color={colors.textTertiary} />,
    };
  };
}
