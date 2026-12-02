import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';

import { Glass } from '@/components/glass/Glass';
import { Icon } from '@/components/ui/Icon';
import { ListRow } from '@/components/ui/ListRow';
import { Pressable } from '@/components/ui/Pressable';
import { Screen } from '@/components/ui/Screen';
import { TabHeader } from '@/components/ui/TabHeader';
import { Text } from '@/components/ui/Text';
import { orderSections, PINNED_SECTIONS, useContent } from '@/data/content';
import type { Resource } from '@/data/types';
import { CultureLinkRow } from '@/features/culture/CultureLinkRow';
import { rowKind } from '@/features/resources/kinds';
import { ReorderLink } from '@/features/resources/ReorderLink';
import { useResourceRow } from '@/features/resources/useResourceRow';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/** Invictus Culture (a screen, not a resource) leads this section, and it starts open. */
const QUICK_LINKS = 'Quick Links';

type Group = { name: string; items: Resource[]; withCulture: boolean };

/**
 * Resources, one folding section each. Quick Links starts open; opening another section
 * closes the rest, so every section's name fits on screen at once. A search shows every
 * match with its section open.
 */
export default function ResourcesScreen() {
  const { resources, resourceSections } = useContent();
  const { role } = useAuth();
  const canEdit = role === 'admin' || role === 'editor';
  const router = useRouter();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(QUICK_LINKS);
  const rowActions = useResourceRow();
  const searching = !!query.trim();

  const groups = useMemo<Group[]>(() => {
    const q = query.trim().toLowerCase();
    const items = q ? resources.filter((r) => `${r.title} ${r.speaker ?? ''} ${r.section}`.toLowerCase().includes(q)) : resources;
    const present = [...new Set(resources.map((r) => r.section))];
    // Older saved content (before sections were stored) works out the order from the items.
    const names = resourceSections ?? orderSections([QUICK_LINKS, ...present], present);
    const showCulture = !q || 'invictus culture photos videos gallery quick links'.includes(q);
    return names
      .map((name) => ({ name, items: items.filter((r) => r.section === name), withCulture: name === QUICK_LINKS && showCulture }))
      .filter((g) => g.items.length || g.withCulture || (!q && canEdit && PINNED_SECTIONS.includes(g.name)));
  }, [query, resources, resourceSections, canEdit]);

  return (
    <Screen tabRoot keyboardShouldPersistTaps="handled">
      <TabHeader title="Resources" />
      <View style={[styles.search, { backgroundColor: colors.fill }]}>
        <Icon name="search" size={16} color={colors.textTertiary} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          placeholder="Search resources"
          placeholderTextColor={colors.textTertiary}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel="Search resources"
        />
      </View>
      {searching ? null : <ReorderLink label="Change order" />}
      {searching && groups.length === 0 ? <Text color="textSecondary">Nothing matches “{query.trim()}”.</Text> : null}
      <View style={styles.sections}>
        {groups.map((g) => (
          <Section
            key={g.name}
            group={g}
            open={searching || open === g.name}
            onToggle={searching ? undefined : () => setOpen((cur) => (cur === g.name ? null : g.name))}
            onAdd={canEdit ? () => router.push(`/resources/edit/new?section=${encodeURIComponent(g.name)}`) : undefined}>
            {g.withCulture ? <CultureLinkRow /> : null}
            {g.items.map((r) => (
              <ListRow key={r.id} icon={rowKind(r).icon} title={r.title} subtitle={r.speaker} meta={rowKind(r).label} {...rowActions(r)} />
            ))}
            {g.items.length === 0 && !g.withCulture ? (
              <Text variant="subheadline" color="textTertiary" style={styles.empty}>
                Nothing here yet. Tap Add to put the first one in. The team sees this section once it has something in it.
              </Text>
            ) : null}
          </Section>
        ))}
      </View>
    </Screen>
  );
}

function Section({
  group,
  open,
  onToggle,
  onAdd,
  children,
}: {
  group: Group;
  open: boolean;
  onToggle?: () => void;
  onAdd?: () => void;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const count = group.items.length + (group.withCulture ? 1 : 0);
  const chevron = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(open ? '90deg' : '0deg', { duration: reduce ? 0 : 200 }) }],
  }));

  return (
    <Animated.View layout={reduce ? undefined : LinearTransition.duration(220)} style={styles.group}>
      <Glass content radius={Radius.lg} tintColor={colors.cardGlass} style={[styles.header, { borderColor: colors.border }]}>
        <Pressable
          onPress={onToggle}
          disabled={!onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${group.name}, ${count} ${count === 1 ? 'item' : 'items'}`}
          style={[styles.headerPress, !onAdd && styles.headerPressEnd]}>
          <Animated.View style={chevron}>
            <Icon name="chevron" size={14} color={open ? colors.brandText : colors.textTertiary} weight="semibold" />
          </Animated.View>
          <Text variant="headline" style={styles.title}>
            {group.name}
          </Text>
          <Text variant="subheadline" color="textTertiary">
            {count}
          </Text>
        </Pressable>
        {onAdd ? (
          <Pressable
            onPress={onAdd}
            haptic={false}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Add to ${group.name}`}
            style={styles.add}>
            <Text variant="subheadline" color="brandText">
              Add
            </Text>
          </Pressable>
        ) : null}
      </Glass>
      {open ? (
        <Animated.View entering={reduce ? undefined : FadeIn.duration(220)} style={styles.items}>
          {children}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: Spacing.md },
  group: { gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  headerPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: 14, paddingLeft: Spacing.lg },
  headerPressEnd: { paddingRight: Spacing.lg },
  title: { flex: 1 },
  add: { paddingVertical: 14, paddingHorizontal: Spacing.lg },
  items: { gap: 12 },
  empty: { paddingHorizontal: Spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, height: 44, borderRadius: Radius.input, paddingHorizontal: Spacing.md },
  searchInput: { flex: 1, height: '100%', fontSize: 17 },
});
