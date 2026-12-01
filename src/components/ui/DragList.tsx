import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Icon } from '@/components/ui/Icon';
import { useTheme } from '@/theme/ThemeProvider';

/** Every row is this tall, so where a dragged row lands is simple arithmetic. */
export const DRAG_ROW_HEIGHT = 64;
const GAP = 10;
const STEP = DRAG_ROW_HEIGHT + GAP;
const SPRING = { damping: 24, stiffness: 300 };

type Props<T> = {
  items: T[];
  keyOf: (item: T) => string;
  /** The row's content; the list adds the grip on the right. */
  renderRow: (item: T) => ReactNode;
  /** Called once, on drop, with the new order (only if it changed). */
  onReorder: (items: T[]) => void;
  /** True while a row is held, so the page can stop scrolling under the finger. */
  onDragging?: (dragging: boolean) => void;
  /** Read out by screen readers on each row's grip, e.g. "Drag to move Level Up!". */
  labelOf: (item: T) => string;
};

/**
 * Drag to reorder: hold the grip (≡) and slide the row; the others make room.
 * Uses React Native's own touch handling, so it needs nothing new in the app build.
 * With a mouse the whole row can be grabbed.
 */
export function DragList<T>({ items, keyOf, renderRow, onReorder, onDragging, labelOf }: Props<T>) {
  const positions = useSharedValue<Record<string, number>>(indexMap(items, keyOf));
  // The list on screen can change underneath (a save finished, another list moved): start from it again.
  useEffect(() => {
    positions.set(indexMap(items, keyOf));
  }, [items, keyOf, positions]);

  const latest = useRef({ items, onReorder, onDragging });
  useEffect(() => {
    latest.current = { items, onReorder, onDragging };
  });

  const drop = () => {
    const { items: list, onReorder: done } = latest.current;
    const next = list.slice().sort((a, b) => positions.get()[keyOf(a)] - positions.get()[keyOf(b)]);
    if (next.some((item, i) => item !== list[i])) done(next);
  };

  return (
    <View style={{ height: Math.max(0, items.length * STEP - GAP) }}>
      {items.map((item) => (
        <Row
          key={keyOf(item)}
          id={keyOf(item)}
          positions={positions}
          label={labelOf(item)}
          onDragging={(d) => latest.current.onDragging?.(d)}
          onDrop={drop}>
          {renderRow(item)}
        </Row>
      ))}
    </View>
  );
}

function Row({
  id,
  positions,
  label,
  onDragging,
  onDrop,
  children,
}: {
  id: string;
  positions: SharedValue<Record<string, number>>;
  label: string;
  onDragging: (dragging: boolean) => void;
  onDrop: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const active = useSharedValue(false);
  const y = useSharedValue(0);
  const [held, setHeld] = useState(false);
  const start = useSharedValue(0);
  // The latest callbacks, read when a touch event arrives (never during render).
  const handlers = useRef({ onDragging, onDrop });
  useEffect(() => {
    handlers.current = { onDragging, onDrop };
  });

  // Made once per row: a new responder mid-drag would lose track of the finger.
  // PanResponder only calls these on touch events, not while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => {
    const end = () => {
      active.set(false);
      setHeld(false);
      handlers.current.onDragging(false);
      handlers.current.onDrop();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        start.set(positions.get()[id] * STEP);
        y.set(start.get());
        active.set(true);
        setHeld(true);
        handlers.current.onDragging(true);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      },
      onPanResponderMove: (_, g) => {
        const last = Object.keys(positions.get()).length - 1;
        const top = Math.min(Math.max(start.get() + g.dy, 0), last * STEP);
        y.set(top);
        const to = Math.round(top / STEP);
        const from = positions.get()[id];
        if (to !== from) {
          positions.set(moveTo(positions.get(), id, from, to));
          if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
        }
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  const style = useAnimatedStyle(() => {
    const slot = (positions.value[id] ?? 0) * STEP;
    return {
      top: active.value ? y.value : withSpring(slot, SPRING),
      zIndex: active.value ? 10 : 0,
      transform: [{ scale: withTiming(active.value ? 1.03 : 1, { duration: 150 }) }],
      opacity: withTiming(active.value ? 0.96 : 1, { duration: 150 }),
    };
  });

  return (
    <Animated.View
      style={[styles.row, Platform.OS === 'web' && styles.rowWeb, style, held && styles.lifted]}
      {...(WHOLE_ROW ? responder.panHandlers : null)}>
      <View style={styles.content}>{children}</View>
      <View
        {...(WHOLE_ROW ? null : responder.panHandlers)}
        style={[styles.grip, Platform.OS === 'web' && styles.gripWeb]}
        accessibilityLabel={`Drag to move ${label}`}
        hitSlop={8}>
        <Icon name="grip" size={20} color={held ? colors.brandText : colors.textTertiary} />
      </View>
    </Animated.View>
  );
}

/**
 * With a mouse (the website on a computer) the whole row can be grabbed. With a finger,
 * only the grip, so swiping anywhere else still scrolls the page.
 */
const WHOLE_ROW = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches;

function indexMap<T>(items: T[], keyOf: (item: T) => string) {
  return Object.fromEntries(items.map((item, i) => [keyOf(item), i]));
}

/** Moves one row from one slot to another; the rows in between shift by one. */
function moveTo(positions: Record<string, number>, id: string, from: number, to: number) {
  const next: Record<string, number> = {};
  for (const [key, p] of Object.entries(positions)) {
    if (key === id) next[key] = to;
    else if (from < to && p > from && p <= to) next[key] = p - 1;
    else if (from > to && p >= to && p < from) next[key] = p + 1;
    else next[key] = p;
  }
  return next;
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 0, right: 0, height: DRAG_ROW_HEIGHT, justifyContent: 'center' },
  // No text highlighting while dragging with a mouse.
  rowWeb: { userSelect: 'none', cursor: WHOLE_ROW ? 'grab' : 'auto' } as object,
  lifted: { boxShadow: '0 10px 24px rgba(0,0,0,0.45)', borderRadius: 22 },
  content: { ...StyleSheet.absoluteFill },
  grip: { position: 'absolute', right: 6, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  // Stops the browser scrolling the page while a finger drags the grip.
  gripWeb: { cursor: 'grab', touchAction: 'none', userSelect: 'none' } as object,
});
