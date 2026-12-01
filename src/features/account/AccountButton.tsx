import { useRouter } from 'expo-router';

import { Pressable } from '@/components/ui/Pressable';

import { MyAvatar } from './MyAvatar';
import { useAccount } from './useAccount';

/**
 * The one account button, top right on every tab: the person's photo, or their initials.
 * Opens the Account sheet (profile, notifications, appearance, sign out).
 */
export function AccountButton() {
  const { name } = useAccount();
  const router = useRouter();
  // Opens the sheet itself rather than through a Link wrapper, so nothing between
  // the tap and the navigation can swallow it.
  return (
    <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel={`Account, ${name}`} onPress={() => router.push('/account')}>
      <MyAvatar size={40} tone="plain" />
    </Pressable>
  );
}


