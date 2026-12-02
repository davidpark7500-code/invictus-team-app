import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, PanResponder, type GestureResponderEvent, type PanResponderGestureState, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { Spacing } from '@/theme/tokens';

/** A square in the photo's own pixels. */
export type CropRect = { originX: number; originY: number; width: number; height: number };
export type CropSource = { uri: string; width: number; height: number };

const MAX_ZOOM = 4;

/**
 * Pick, then crop square in our own screen. iPhone's built-in crop screen (allowsEditing) uses
 * the older photo picker, which can't open photos kept only in iCloud, so some photos failed.
 * Usage: `const [cropper, cropSquare] = useSquareCrop()`, render `{cropper}`, then
 * `await cropSquare(asset)` gives the square to keep, or null if they cancelled.
 */
export function useSquareCrop() {
  const [job, setJob] = useState<{ source: CropSource; resolve: (rect: CropRect | null) => void } | null>(null);
  const cropSquare = (source: CropSource) => new Promise<CropRect | null>((resolve) => setJob({ source, resolve }));
  const element = job ? (
    <SquareCropper
      key={job.source.uri}
      source={job.source}
      onDone={(rect) => {
        job.resolve(rect);
        setJob(null);
      }}
    />
  ) : null;
  return [element, cropSquare] as const;
}

function SquareCropper({ source, onDone }: { source: CropSource; onDone: (rect: CropRect | null) => void }) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const frame = Math.min(screenW - Spacing.lg * 2, screenH - 320, 440);
  // Scale at which the photo just covers the square.
  const base = Math.max(frame / source.width, frame / source.height);

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const zoom = useSharedValue(1);

  /** Keep the photo covering the whole square. */
  const clamp = (x: number, y: number, z: number) => {
    const zz = Math.min(Math.max(z, 1), MAX_ZOOM);
    const maxX = (source.width * base * zz - frame) / 2;
    const maxY = (source.height * base * zz - frame) / 2;
    tx.set(Math.min(Math.max(x, -maxX), maxX));
    ty.set(Math.min(Math.max(y, -maxY), maxY));
    zoom.set(zz);
  };

  // Made once: a new responder mid-gesture would lose the finger. Its handlers run on touch
  // events only, never while rendering.
  const [responder] = useState(() => {
    let start = { x: 0, y: 0, z: 1, dist: 0, midX: 0, midY: 0, dx: 0, dy: 0, pinching: false };
    const touchesOf = (e: GestureResponderEvent) => e.nativeEvent.touches ?? [];
    const begin = (e: GestureResponderEvent, g: PanResponderGestureState) => {
      const t = touchesOf(e);
      const pinching = t.length >= 2;
      start = {
        x: tx.get(),
        y: ty.get(),
        z: zoom.get(),
        pinching,
        dist: pinching ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) : 0,
        midX: pinching ? (t[0].pageX + t[1].pageX) / 2 : 0,
        midY: pinching ? (t[0].pageY + t[1].pageY) / 2 : 0,
        // Drags use the gesture's own distance, which a mouse on a computer reports too.
        dx: g.dx,
        dy: g.dy,
      };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: begin,
      onPanResponderMove: (e, g) => {
        const t = touchesOf(e);
        // A second finger landed or lifted: restart from where things are now.
        if (t.length >= 2 !== start.pinching) return begin(e, g);
        if (start.pinching) {
          const dist = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
          const midX = (t[0].pageX + t[1].pageX) / 2;
          const midY = (t[0].pageY + t[1].pageY) / 2;
          const z = start.z * (start.dist ? dist / start.dist : 1);
          const k = Math.min(Math.max(z, 1), MAX_ZOOM) / start.z;
          clamp(start.x * k + (midX - start.midX), start.y * k + (midY - start.midY), z);
        } else {
          clamp(start.x + (g.dx - start.dx), start.y + (g.dy - start.dy), start.z);
        }
      },
    });
  });

  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: zoom.value }],
  }));

  const step = (factor: number) => {
    const z = Math.min(Math.max(zoom.get() * factor, 1), MAX_ZOOM);
    const k = z / zoom.get();
    clamp(tx.get() * k, ty.get() * k, z);
  };

  const finish = () => {
    const shown = base * zoom.get();
    const side = Math.min(frame / shown, source.width, source.height);
    const left = (source.width * shown - frame) / 2 - tx.get();
    const top = (source.height * shown - frame) / 2 - ty.get();
    const originX = Math.min(Math.max(Math.round(left / shown), 0), Math.floor(source.width - side));
    const originY = Math.min(Math.max(Math.round(top / shown), 0), Math.floor(source.height - side));
    onDone({ originX, originY, width: Math.floor(side), height: Math.floor(side) });
  };

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => onDone(null)}>
      <View style={[styles.root, { paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.lg }]}>
        <Text variant="headline" style={styles.title}>
          Move and zoom
        </Text>
        <Text variant="footnote" style={styles.hint}>
          Drag to move. Pinch, or use − and +, to zoom.
        </Text>

        <View style={[styles.frame, { width: frame, height: frame }]} {...responder.panHandlers}>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                width: source.width * base,
                height: source.height * base,
                left: (frame - source.width * base) / 2,
                top: (frame - source.height * base) / 2,
              },
              styles.photo,
              photoStyle,
            ]}>
            <Image source={{ uri: source.uri }} style={StyleSheet.absoluteFill} contentFit="fill" />
          </Animated.View>
          <View pointerEvents="none" style={styles.border} />
        </View>

        <View style={styles.zoomRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => step(1 / 1.25)} style={styles.zoomButton} hitSlop={8}>
            <Icon name="remove" size={18} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => step(1.25)} style={styles.zoomButton} hitSlop={8}>
            <Icon name="add" size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.actions}>
          <View style={styles.flex}>
            <Button label="Cancel" variant="glass" onPress={() => onDone(null)} />
          </View>
          <View style={styles.flex}>
            <Button label="Use photo" onPress={finish} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg },
  title: { color: '#FFFFFF' },
  hint: { color: 'rgba(255,255,255,0.7)', textAlign: 'center' },
  frame: { overflow: 'hidden', marginTop: Spacing.md, backgroundColor: '#111111', touchAction: 'none' } as object,
  photo: { position: 'absolute' },
  border: { ...StyleSheet.absoluteFill, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' },
  zoomRow: { flexDirection: 'row', gap: Spacing.lg, marginTop: Spacing.sm },
  zoomButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  actions: { flexDirection: 'row', gap: Spacing.md, width: '100%', maxWidth: 440, marginTop: 'auto' },
  flex: { flex: 1 },
});
