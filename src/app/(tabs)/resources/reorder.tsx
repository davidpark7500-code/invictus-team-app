import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { ListRow } from '@/components/ui/ListRow';
import { Pressable } from '@/components/ui/Pressable';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { useContent } from '@/data/content';
import { loadResourceOrder, type OrderSection, saveResourceOrder } from '@/features/admin/adminContent';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

type Status = { kind: 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string };

/** Admins move sections, and the links inside each section, up and down. Every move saves by itself. */
export default function ReorderResourcesScreen() {
  const { role } = useAuth();
  if (role !== 'admin') {
    return (
      <Screen>
        <Text color="textSecondary">Only admins can change the order.</Text>
      </Screen>
    );
  }
  return <Reorder />;
}

function Reorder() {
  const { refresh } = useContent();
  const [sections, setSections] = useState<OrderSection[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  // What the server holds now, so each save writes only what changed.
  const savedNames = useRef<string[]>([]);
  const savedOrder = useRef(new Map<string, number>());
  const pending = useRef<OrderSection[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    loadResourceOrder().then((result) => {
      if (typeof result === 'string') return setLoadError(result);
      savedNames.current = result.map((s) => s.name);
      for (const s of result) for (const it of s.items) savedOrder.current.set(it.id, it.sort_order);
      setSections(result);
    });
  }, []);

  const persist = (next: OrderSection[]) => {
    queue.current = queue.current.then(async () => {
      setStatus({ kind: 'saving' });
      const known = next.map((s) => ({ ...s, items: s.items.map((it) => ({ ...it, sort_order: savedOrder.current.get(it.id) ?? -1 })) }));
      const err = await saveResourceOrder(known, savedNames.current);
      if (err) return setStatus({ kind: 'error', message: err });
      savedNames.current = next.map((s) => s.name);
      for (const s of next) s.items.forEach((it, i) => savedOrder.current.set(it.id, i + 1));
      setStatus({ kind: 'saved' });
      refresh();
    });
  };

  // Several quick taps become one save.
  const change = (next: OrderSection[]) => {
    setSections(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      pending.current = null;
      persist(next);
    }, 600);
  };

  // Leaving right after a tap still saves it.
  useEffect(
    () => () => {
      if (timer.current && pending.current) {
        clearTimeout(timer.current);
        persist(pending.current);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (loadError) {
    return (
      <Screen>
        <Text color="danger">{loadError}</Text>
      </Screen>
    );
  }
  if (!sections) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }

  const moveSection = (from: number, to: number) => change(move(sections, from, to));
  const moveItem = (si: number, from: number, to: number) =>
    change(sections.map((s, i) => (i === si ? { ...s, items: move(s.items, from, to) } : s)));

  return (
    <Screen playerInset={false}>
      <Text variant="subheadline" color="textSecondary" style={styles.intro}>
        Tap the arrows to move things up or down. Each change saves by itself and shows for the team the next time their app refreshes.
      </Text>
      <StatusLine status={status} />

      <SectionHeader title="Sections" />
      <View style={styles.group}>
        {sections.map((s, i) => (
          <ListRow
            key={s.name}
            title={s.name}
            meta={s.items.length === 1 ? '1 item' : `${s.items.length} items`}
            trailing={<Arrows label={s.name} index={i} count={sections.length} onMove={(to) => moveSection(i, to)} />}
          />
        ))}
      </View>

      {sections.map((s, si) => (
        <View key={s.name} style={styles.group}>
          <SectionHeader title={s.name} />
          {s.name === 'Quick Links' ? (
            <Text variant="footnote" color="textTertiary" style={styles.note}>
              Invictus Culture always shows first. These also show on Home in this order.
            </Text>
          ) : null}
          {s.items.length ? (
            s.items.map((it, i) => (
              <ListRow
                key={it.id}
                title={it.title}
                meta={it.published ? undefined : 'Hidden'}
                trailing={<Arrows label={it.title} index={i} count={s.items.length} onMove={(to) => moveItem(si, i, to)} />}
              />
            ))
          ) : (
            <Text variant="footnote" color="textTertiary" style={styles.note}>
              Nothing here yet.
            </Text>
          )}
        </View>
      ))}
    </Screen>
  );
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function Arrows({ label, index, count, onMove }: { label: string; index: number; count: number; onMove: (to: number) => void }) {
  return (
    <View style={styles.arrows}>
      <ArrowButton icon="up" label={`Move ${label} up`} disabled={index === 0} onPress={() => onMove(index - 1)} />
      <ArrowButton icon="down" label={`Move ${label} down`} disabled={index === count - 1} onPress={() => onMove(index + 1)} />
    </View>
  );
}

function ArrowButton({ icon, label, disabled, onPress }: { icon: 'up' | 'down'; label: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.9}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[styles.arrow, { backgroundColor: colors.fill }, disabled && styles.off]}>
      <Icon name={icon} size={16} color={colors.text} weight="semibold" />
    </Pressable>
  );
}

function StatusLine({ status }: { status: Status }) {
  const { colors } = useTheme();
  if (status.kind === 'idle') return null;
  if (status.kind === 'error') {
    return (
      <Text variant="footnote" color="danger" style={styles.intro}>
        Couldn’t save: {status.message}
      </Text>
    );
  }
  return (
    <View style={styles.status}>
      {status.kind === 'saving' ? <ActivityIndicator size="small" /> : <Icon name="check" size={14} color={colors.brandText} weight="bold" />}
      <Text variant="footnote" color={status.kind === 'saving' ? 'textSecondary' : 'brandText'}>
        {status.kind === 'saving' ? 'Saving…' : 'Saved'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: Spacing.xs },
  note: { paddingHorizontal: Spacing.xs },
  group: { gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.xs },
  arrows: { flexDirection: 'row', gap: Spacing.sm },
  arrow: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.3 },
});
