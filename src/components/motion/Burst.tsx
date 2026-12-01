import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/ui/Icon';
import { useTheme } from '@/theme/ThemeProvider';

type Kind = 'confetti' | 'hearts' | 'kudos';

type Props = {
  /** Bump this number to play the burst again (0 plays nothing). */
  trigger: number;
  /** Where it bursts from, inside the parent. */
  x: number;
  y: number;
  kind?: Kind;
};

const COUNT: Record<Kind, number> = { confetti: 26, hearts: 9, kudos: 8 };
const DURATION: Record<Kind, number> = { confetti: 1300, hearts: 950, kudos: 800 };

/**
 * A short burst from one point: gold and blue confetti for big moments, or a few hearts or
 * thumbs for a reaction. Lays over its parent and never takes touches. Nothing plays when
 * the phone's Reduce Motion setting is on.
 */
export function Burst({ trigger, x, y, kind = 'confetti' }: Props) {
  const reduce = useReducedMotion();
  if (!trigger || reduce) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: COUNT[kind] }, (_, i) => (
        // A new key per trigger remounts the pieces, so each burst starts fresh.
        <Piece key={`${trigger}-${i}`} index={i} seed={trigger} x={x} y={y} kind={kind} />
      ))}
    </View>
  );
}

/** The same "random" numbers every render for a given piece, so renders stay pure. */
function rand(seed: number, i: number, salt: number) {
  const v = Math.sin(seed * 97.13 + i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function Piece({ index, seed, x, y, kind }: { index: number; seed: number; x: number; y: number; kind: Kind }) {
  const { colors } = useTheme();
  const t = useSharedValue(0);
  const confetti = kind === 'confetti';
  const count = COUNT[kind];

  // Confetti fans out all round and falls; reactions float up and spread a little.
  const angle = confetti ? (index / count) * Math.PI * 2 + rand(seed, index, 1) * 0.6 : -Math.PI / 2 + (rand(seed, index, 1) - 0.5) * 1.4;
  const speed = confetti ? 120 + rand(seed, index, 2) * 140 : 70 + rand(seed, index, 2) * 70;
  const dx = Math.cos(angle) * speed;
  const dy = Math.sin(angle) * speed;
  const gravity = confetti ? 260 : -30;
  const spin = (rand(seed, index, 3) - 0.5) * 720;
  const delay = confetti ? 0 : index * 45;
  const palette = [colors.brand, colors.blue, '#FFFFFF', colors.brandText];
  const tint = palette[index % palette.length];
  const size = confetti ? 6 + rand(seed, index, 4) * 4 : 16 + rand(seed, index, 4) * 8;
  const icon: IconName = kind === 'hearts' ? 'heartFill' : 'kudosFill';

  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: DURATION[kind], easing: Easing.out(Easing.quad) })));
  }, [t, delay, kind]);

  const style = useAnimatedStyle(() => {
    const p = t.value;
    return {
      opacity: p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3,
      transform: [
        { translateX: dx * p },
        { translateY: dy * p + gravity * p * p },
        { rotate: `${spin * p}deg` },
        { scale: confetti ? 1 : 0.6 + Math.min(p * 3, 1) * 0.5 },
      ],
    };
  });

  return (
    <Animated.View style={[styles.piece, { left: x - size / 2, top: y - size / 2 }, style]}>
      {confetti ? (
        <View
          style={{ width: size, height: size * (index % 3 === 0 ? 1 : 1.6), borderRadius: index % 3 === 0 ? size / 2 : 2, backgroundColor: tint }}
        />
      ) : (
        <Icon name={icon} size={size} color={kind === 'hearts' ? '#FF3B5C' : colors.brand} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  piece: { position: 'absolute' },
});
