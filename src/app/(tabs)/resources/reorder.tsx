import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { DragList } from '@/components/ui/DragList';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { useContent } from '@/data/content';
import { loadResourceOrder, type OrderItem, type OrderSection, saveResourceOrder } from '@/features/admin/adminContent';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/tokens';

type Status = { kind: 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string };

/** Admins drag sections, and the links inside each section, into order. Every move saves by itself. */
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
  const [dragging, setDragging] = useState(false);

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

  const setSection = (si: number, items: OrderItem[]) => change(sections.map((s, i) => (i === si ? { ...s, items } : s)));

  return (
    <Screen playerInset={false} scrollEnabled={!dragging}>
      <Text variant="subheadline" color="textSecondary" style={styles.intro}>
        Drag to change the order. Changes save on their own.
      </Text>
      <StatusLine status={status} />

      <SectionHeader title="Sections" />
      <DragList
        items={sections}
        keyOf={sectionKey}
        labelOf={sectionKey}
        onReorder={change}
        onDragging={setDragging}
        renderRow={(s) => <DragRow title={s.name} meta={s.items.length === 1 ? '1 item' : `${s.items.length} items`} />}
      />

      {sections.map((s, si) => (
        <View key={s.name} style={styles.group}>
          <SectionHeader title={s.name} />
          {s.name === 'Quick Links' ? (
            <Text variant="footnote" color="textTertiary" style={styles.note}>
              Invictus Culture always shows first. These also show on Home in this order.
            </Text>
          ) : null}
          {s.items.length ? (
            <DragList
              items={s.items}
              keyOf={itemKey}
              labelOf={itemTitle}
              onReorder={(items) => setSection(si, items)}
              onDragging={setDragging}
              renderRow={(it) => <DragRow title={it.title} meta={it.published ? undefined : 'Hidden'} />}
            />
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

const sectionKey = (s: OrderSection) => s.name;
const itemKey = (it: OrderItem) => it.id;
const itemTitle = (it: OrderItem) => it.title;

/** One row: a card with the name, room on the right for the grip. */
function DragRow({ title, meta }: { title: string; meta?: string }) {
  return (
    <Card padded={false} style={styles.card}>
      <Text variant="headline" numberOfLines={1}>
        {title}
      </Text>
      {meta ? (
        <Text variant="caption" color="textTertiary">
          {meta}
        </Text>
      ) : null}
    </Card>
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
      {status.kind === 'saving' ? <ActivityIndicator size="small" /> : <Icon name="check" size={14} color={colors.brandText} weight="bold" animationSpec={{ effect: { type: 'bounce' } }} />}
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
  card: { flex: 1, justifyContent: 'center', gap: 2, paddingLeft: Spacing.lg, paddingRight: 60 },
});
