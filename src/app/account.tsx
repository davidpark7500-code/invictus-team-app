import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Glass, GlassGroup } from '@/components/glass/Glass';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { DeleteAccount } from '@/features/account/DeleteAccount';
import { EditNameSheet } from '@/features/account/EditNameSheet';
import { countNewFeedback } from '@/features/account/feedback';
import { countPendingSubmissions, countUsers } from '@/features/admin/submissions';
import { useSquareCrop } from '@/components/media/SquareCropper';
import { MyAvatar } from '@/features/account/MyAvatar';
import { chooseProfilePhoto, removeProfilePhoto } from '@/features/account/profilePhoto';
import { useAccount } from '@/features/account/useAccount';
import { NotificationSettings } from '@/features/account/NotificationSettings';
import { useAuth } from '@/lib/AuthProvider';
import { type ThemePreference, useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/** Served from the web build's public/ folder; also the URL given to App Store Connect and Google Play. */
const PRIVACY_URL = 'https://invictus-team-app.vercel.app/privacy.html';

const options: { value: ThemePreference; label: string; icon: IconName }[] = [
  { value: 'system', label: 'System', icon: 'auto' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

/** Everything personal in one place, opened from the account button on every tab. */
export default function AccountScreen() {
  const { preference, setPreference, colors, reduceTransparency } = useTheme();
  const { demoMode, role, signOut, session, photoUrl, setPhotoUrl } = useAuth();
  const { name, email } = useAccount();
  const router = useRouter();
  const [editingName, setEditingName] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [cropper, cropSquare] = useSquareCrop();
  // Admins: how much feedback is waiting.
  const [newFeedback, setNewFeedback] = useState(0);
  // Admins: editors' changes waiting for approval.
  const [waiting, setWaiting] = useState(0);
  const [userCount, setUserCount] = useState(0);
  useEffect(() => {
    if (role !== 'admin') return;
    let cancelled = false;
    countNewFeedback()
      .then((n) => !cancelled && setNewFeedback(n))
      .catch(() => {});
    countPendingSubmissions()
      .then((n) => !cancelled && setWaiting(n))
      .catch(() => {});
    countUsers()
      .then((n) => !cancelled && setUserCount(n))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [role]);

  const changePhoto = async () => {
    if (!session) return;
    setPhotoError(null);
    setPhotoBusy(true);
    const result = await chooseProfilePhoto(session.user.id, cropSquare);
    setPhotoBusy(false);
    if (result.url) setPhotoUrl(result.url);
    if (result.error) setPhotoError(result.error);
  };
  const removePhoto = async () => {
    if (!session) return;
    setPhotoBusy(true);
    const error = await removeProfilePhoto(session.user.id);
    setPhotoBusy(false);
    if (error) setPhotoError(error);
    else setPhotoUrl(null);
  };

  return (
    <Screen playerInset={false} contentContainerStyle={styles.content}>
      {cropper}
      <View style={styles.header}>
        <Text variant="title1">Account</Text>
        <Button label="Close" variant="quiet" onPress={() => router.back()} />
      </View>

      <Card>
        <View style={styles.profile}>
          <MyAvatar size={64} />
          <View style={styles.profileText}>
            <Text variant="headline" numberOfLines={1}>
              {name}
            </Text>
            <Text variant="subheadline" color="textSecondary" numberOfLines={2}>
              {demoMode
                ? 'Demo mode \u00b7 sample data'
                : [email, role === 'admin' ? 'Admin' : role === 'editor' ? 'Editor' : 'Team member'].filter(Boolean).join(' \u00b7 ')}
            </Text>
          </View>
        </View>
        {!demoMode ? (
          <View style={styles.editName}>
            <Button label={photoUrl ? 'Change photo' : 'Add a photo'} icon="photo" variant="glass" loading={photoBusy} onPress={changePhoto} />
            <Button label="Edit name" icon="edit" variant="glass" onPress={() => setEditingName(true)} />
            {photoUrl ? <Button label="Remove photo" variant="quiet" disabled={photoBusy} onPress={removePhoto} /> : null}
            <Text variant="caption" color="textTertiary">
              Your photo shows beside your name on the Leaderboard.
            </Text>
            {photoError ? (
              <Text variant="footnote" color="danger">
                {photoError}
              </Text>
            ) : null}
          </View>
        ) : null}
      </Card>
      <EditNameSheet open={editingName} onClose={() => setEditingName(false)} current={name} />

      <Text variant="footnote" color="textSecondary" style={styles.label}>
        NOTIFICATIONS
      </Text>
      <Card>
        <NotificationSettings />
      </Card>

      {role === 'admin' ? (
        <>
          <Text variant="footnote" color="textSecondary" style={styles.label}>
            ADMIN
          </Text>
          <Card>
            <View style={styles.editName}>
              <Button
                label={waiting ? `Review changes · ${waiting} waiting` : 'Review changes'}
                icon="check"
                variant="glass"
                onPress={() => router.push('/review')}
              />
              <Button
                label={userCount ? `App users · ${userCount}` : 'App users'}
                icon="list"
                variant="glass"
                onPress={() => router.push('/users')}
              />
              <Button label="Sales totals" icon="chart" variant="glass" onPress={() => router.push('/sales-totals')} />
              <Text variant="caption" color="textTertiary">
                See everyone in the app and change their role. Editors add and change events and resources; nothing they send goes live until you
                approve it.
              </Text>
            </View>
          </Card>
        </>
      ) : role === 'editor' ? (
        <>
          <Text variant="footnote" color="textSecondary" style={styles.label}>
            EDITOR
          </Text>
          <Card>
            <View style={styles.editName}>
              <Text variant="subheadline" color="textSecondary">
                You can add and change events and resources. An admin approves each change before the team sees it.
              </Text>
              <Button label="Your submissions" icon="check" variant="glass" onPress={() => router.push('/review')} />
            </View>
          </Card>
        </>
      ) : null}

      {!demoMode ? (
        <>
          <Text variant="footnote" color="textSecondary" style={styles.label}>
            FEEDBACK
          </Text>
          <Card>
            <View style={styles.editName}>
              <Text variant="subheadline" color="textSecondary">
                Got an idea, or found something that isn’t working? Tell us.
              </Text>
              <Button label="Send feedback or an idea" icon="feedback" variant="glass" onPress={() => router.push('/feedback')} />
              {role === 'admin' && newFeedback ? (
                <Text variant="caption" color="brandText">
                  {newFeedback} new from the team: open it to read them.
                </Text>
              ) : null}
            </View>
          </Card>
        </>
      ) : null}

      <Text variant="footnote" color="textSecondary" style={styles.label}>
        APPEARANCE
      </Text>
      <GlassGroup spacing={8} style={styles.segment}>
        {options.map((opt) => {
          const selected = preference === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setPreference(opt.value)} style={styles.segmentItem}>
              <Glass
                interactive
                radius={Radius.md}
                tintColor={selected ? colors.brandSoft : undefined}
                style={[styles.segmentInner, selected && { borderColor: colors.brand, borderWidth: 1 }]}>
                <Icon name={opt.icon} size={20} color={selected ? colors.brandText : colors.textSecondary} />
                <Text variant="subheadline" color={selected ? 'brandText' : 'textSecondary'}>
                  {opt.label}
                </Text>
              </Glass>
            </Pressable>
          );
        })}
      </GlassGroup>
      {reduceTransparency ? (
        <Text variant="caption" color="textTertiary">
          Reduce Transparency is on, so glass surfaces are shown solid.
        </Text>
      ) : null}

      {!demoMode ? (
        <Card>
          <Button label="Sign out" icon="signOut" variant="quiet" onPress={signOut} />
          <DeleteAccount />
        </Card>
      ) : null}

      <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} haptic={false} accessibilityRole="link" style={styles.about}>
        <Text variant="caption" color="textSecondary" style={styles.centerText}>
          Privacy policy
        </Text>
      </Pressable>
      <Text variant="caption" color="textTertiary" style={styles.centerText}>
        Invictus Team · {Constants.expoConfig?.version ?? ''}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { paddingHorizontal: Spacing.xs, marginBottom: -Spacing.sm, letterSpacing: 0.6 },
  segment: { flexDirection: 'row', gap: Spacing.sm },
  segmentItem: { flex: 1 },
  segmentInner: { alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.md },
  profile: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  profileText: { flex: 1, gap: 2 },
  editName: { marginTop: Spacing.md, gap: Spacing.sm },
  about: { alignSelf: 'center', marginTop: Spacing.lg, padding: Spacing.xs },
  centerText: { textAlign: 'center' },
});
