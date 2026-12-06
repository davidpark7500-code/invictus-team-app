import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';

type Anchor = ComponentRef<typeof View>;

/**
 * Where the rings start: your photo on the podium or in the ranking. Each registers itself while
 * it's on screen; the podium wins when both are visible.
 */
const anchors: Record<'podium' | 'row', Anchor | null> = { podium: null, row: null };

export function setRingAnchor(key: 'podium' | 'row', view: Anchor | null) {
  anchors[key] = view;
}

type Box = { x: number; y: number; size: number };

function measure(view: Anchor): Promise<Box | null> {
  return new Promise((resolve) => {
    try {
      view.measureInWindow((x, y, w, h) => resolve(w ? { x: x + w / 2, y: y + h / 2, size: w } : null));
    } catch {
      resolve(null);
    }
  });
}

function corner(view: Anchor): Promise<{ x: number; y: number }> {
  return new Promise((resolve) => {
    try {
      view.measureInWindow((x, y) => resolve({ x, y }));
    } catch {
      resolve({ x: 0, y: 0 });
    }
  });
}

/** Give the row time to slide and the podium to rise, then check every so often until your photo holds still. */
const SETTLE_MS = 500;
const CHECK_EVERY_MS = 120;
const MAX_CHECKS = 12;
const RINGS = 3;
const SPARKS = 16;
/** How wide the last ring gets, whatever the photo's size. */
const RING_REACH = 220;

/**
 * Thin gold rings pulse out from your photo while fine gold sparks drift up. Lays over the
 * screen and never takes touches. Plays nothing with Reduce Motion on, or when your photo is
 * scrolled out of sight.
 */
export function GoldRings({ trigger }: { trigger: number }) {
  const reduce = useReducedMotion();
  const { height } = useWindowDimensions();
  const layer = useRef<Anchor>(null);
  const [at, setAt] = useState<{ box: Box; n: number } | null>(null);

  useEffect(() => {
    if (!trigger || reduce) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let last: Box | null = null;
    let tries = 0;
    // Your photo may still be sliding to its new place: start once it holds still.
    const check = async () => {
      if (!live) return;
      // Positions come in window terms; make them relative to this layer.
      const origin = layer.current ? await corner(layer.current) : { x: 0, y: 0 };
      let found: Box | null = null;
      for (const key of ['podium', 'row'] as const) {
        const view = anchors[key];
        const box = view ? await measure(view) : null;
        if (box && box.y >= 0 && box.y <= height) {
          found = { ...box, x: box.x - origin.x, y: box.y - origin.y };
          break;
        }
      }
      tries += 1;
      const still = !!found && !!last && Math.abs(found.x - last.x) < 2 && Math.abs(found.y - last.y) < 2;
      if (still || tries >= MAX_CHECKS) {
        if (found && live) setAt({ box: found, n: trigger });
        return;
      }
      last = found;
      timer = setTimeout(check, CHECK_EVERY_MS);
    };
    timer = setTimeout(check, SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [trigger, reduce, height]);

  return (
    <View ref={layer} style={StyleSheet.absoluteFill} pointerEvents="none">
      {at
        ? [
            ...Array.from({ length: RINGS }, (_, i) => <Ring key={`r${at.n}-${i}`} box={at.box} delay={i * 260} />),
            ...Array.from({ length: SPARKS }, (_, i) => <Spark key={`s${at.n}-${i}`} box={at.box} index={i} seed={at.n} />),
          ]
        : null}
    </View>
  );
}

function Ring({ box, delay }: { box: Box; delay: number }) {
  const { colors } = useTheme();
  const t = useSharedValue(0);
  const end = Math.max(3, RING_REACH / box.size);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value === 0 ? 0 : 0.95 * (1 - t.value),
    transform: [{ scale: 1 + (end - 1) * t.value }],
  }));
  return (
    <Animated.View
      style={[
        styles.ring,
        { left: box.x - box.size / 2, top: box.y - box.size / 2, width: box.size, height: box.size, borderRadius: box.size / 2, borderColor: colors.brand },
        style,
      ]}
    />
  );
}

/** The same "random" numbers every render for a given spark, so renders stay pure. */
function rand(seed: number, i: number, salt: number) {
  const v = Math.sin(seed * 91.7 + i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function Spark({ box, index, seed }: { box: Box; index: number; seed: number }) {
  const { colors } = useTheme();
  const t = useSharedValue(0);
  const dx = (rand(seed, index, 1) - 0.5) * 220;
  const dy = (rand(seed, index, 2) - 0.5) * 24;
  const rise = 110 + rand(seed, index, 3) * 70;
  const delay = rand(seed, index, 4) * 800;
  const size = 2.5 + rand(seed, index, 5) * 2;
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => {
    const p = t.value;
    return {
      opacity: p === 0 ? 0 : p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85,
      transform: [{ translateY: -rise * p }],
    };
  });
  return (
    <Animated.View
      style={[
        styles.spark,
        {
          left: box.x + dx - size / 2,
          top: box.y + dy - size / 2,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.brand,
          shadowColor: colors.brand,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 1.5 },
  spark: { position: 'absolute', shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
});
