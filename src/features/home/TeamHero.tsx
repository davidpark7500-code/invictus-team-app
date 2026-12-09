import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, interpolate, type SharedValue, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { palettes, Radius, Spacing } from '@/theme/tokens';

/** Ink used under the photo in both themes, so white text always reads. */
const INK = '#0B0B0F';

/**
 * Team photo as a full-width hero. The photo sits at the top of a dark card and
 * fades into it, so the welcome line sits below the people, never on their faces.
 * With `onPress`, the whole card is a button (it opens Invictus Culture).
 */
export function TeamHero({ onPress, scrollY }: { onPress?: () => void; scrollY?: SharedValue<number> }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();

  // Scrolling Home: the card dims a little as it leaves. Opacity only: scaling the card, or
  // sweeping a light band across it, made the photo look soft for a moment on iPhone. The dim
  // is a dark layer over the card, not the card's own opacity: fading the whole card (photo,
  // text, rounded clip) means iPhone redraws all of it off screen on every frame of a scroll.
  const dim = useAnimatedStyle(() => {
    const y = scrollY?.value ?? 0;
    return { opacity: reduce ? 0 : interpolate(y, [0, 420], [0, 0.45], 'clamp') };
  });

  return (
    <Animated.View entering={FadeIn.duration(500)}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel="Welcome to the Movement. Explore our culture: photos and videos from our events"
        style={[styles.card, { borderColor: colors.border }]}>
        <View style={styles.photoFrame}>
          <View style={styles.photo}>
            <Image
              source={require('@/assets/team-photo.jpg')}
              style={StyleSheet.absoluteFill}
              // Whole photo, never trimmed (any spare space is the card's own black).
              contentFit="contain"
              transition={300}
              accessibilityLabel="The Invictus team together at an event"
            />
            <LinearGradient
              colors={['rgba(11,11,15,0)', 'rgba(11,11,15,0.35)', INK]}
              locations={[0.86, 0.95, 1]}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
          </View>
        </View>
        <Animated.View entering={FadeInDown.delay(150).duration(500)} style={styles.copy}>
          <Text variant="caption" style={[styles.eyebrow, { color: palettes.dark.brandText }]}>
            THE INVICTUS TEAM
          </Text>
          <Text variant="title1" style={styles.title}>
            Welcome to the Movement.
          </Text>
          <Text variant="subheadline" style={styles.subtitle}>
            Welcome to our Culture.
          </Text>
          {onPress ? (
            <View style={styles.more}>
              <Text variant="subheadline" style={[styles.moreLabel, { color: palettes.dark.brandText }]}>
                Explore our culture
              </Text>
              <View style={[styles.moreArrow, { backgroundColor: palettes.dark.brand }]}>
                <Icon name="chevron" size={14} color={palettes.dark.onBrand} weight="bold" />
              </View>
            </View>
          ) : null}
        </Animated.View>
        <Animated.View style={[styles.dim, dim]} pointerEvents="none" />
        <View style={styles.sheen} pointerEvents="none" />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: INK,
  },
  // Padding, not margins, on the frame: iPhone Safari sized a box with margins and an
  // aspect ratio from the full width, which made it too tall and trimmed the sides.
  photoFrame: { paddingTop: Spacing.md, paddingHorizontal: Spacing.md },
  /**
   * Source photo is 1093 × 608; the box matches it exactly so no one is cropped. Its rounded
   * frame is black in the file, and it sits the same distance from the top and both sides.
   */
  photo: { width: '100%', aspectRatio: 1093 / 608, overflow: 'hidden', borderRadius: Radius.lg },
  copy: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.xs, paddingBottom: Spacing.xl, gap: Spacing.xxs },
  eyebrow: { letterSpacing: 1.6, fontWeight: '700' },
  title: { color: '#FFFFFF' },
  subtitle: { color: 'rgba(255,255,255,0.85)' },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  moreLabel: { fontWeight: '600' },
  moreArrow: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  // Thin top highlight, like light catching a glass edge.
  sheen: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radius.xl,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
});
