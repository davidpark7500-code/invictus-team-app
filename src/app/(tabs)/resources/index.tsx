import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { ListRow } from '@/components/ui/ListRow';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { TabHeader } from '@/components/ui/TabHeader';
import { useContent } from '@/data/content';
import { CultureLinkRow } from '@/features/culture/CultureLinkRow';
import { rowKind } from '@/features/resources/kinds';
import { useResourceRow } from '@/features/resources/useResourceRow';
import { ReorderLink } from '@/features/resources/ReorderLink';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Radius, Spacing } from '@/theme/tokens';

/** Section order follows the order items appear in the data. */

export default function ResourcesScreen() {
  const { resources } = useContent();
  const { role } = useAuth();
  const router = useRouter();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const rowActions = useResourceRow();

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = q
      ? resources.filter((r) => `${r.title} ${r.speaker ?? ''} ${r.section}`.toLowerCase().includes(q))
      : resources;
    const sections = [...new Set(resources.map((r) => r.section))];
    if (!sections.includes(QUICK_LINKS)) sections.unshift(QUICK_LINKS);
    const showCulture = !q || 'invictus culture photos videos gallery quick links'.includes(q);
    return sections
      .map((s) => [s, items.filter((r) => r.section === s)] as const)
      .filter(([s, list]) => list.length || (s === QUICK_LINKS && showCulture))
      .map(([s, list]) => [s, list, s === QUICK_LINKS && showCulture] as const);
  }, [query, resources]);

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
      {query ? null : <ReorderLink label="Change order" />}
      {grouped.map(([section, list, withCulture]) => (
        <View key={section} style={styles.group}>
          <SectionHeader
            title={section}
            action={role === 'admin' || role === 'editor' ? 'Add' : undefined}
            onAction={() => router.push(`/resources/edit/new?section=${encodeURIComponent(section)}`)}
          />
          {withCulture ? <CultureLinkRow /> : null}
          {list.map((r) => (
            <ListRow
              key={r.id}
              icon={rowKind(r).icon}
              title={r.title}
              subtitle={r.speaker}
              meta={rowKind(r).label}
              {...rowActions(r)}
            />
          ))}
        </View>
      ))}
    </Screen>
  );
}

/** Invictus Culture (a screen, not a resource) leads this section. */
const QUICK_LINKS = 'Quick Links';

const styles = StyleSheet.create({
  group: { gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, height: 44, borderRadius: Radius.input, paddingHorizontal: Spacing.md },
  searchInput: { flex: 1, height: '100%', fontSize: 17 },
});
