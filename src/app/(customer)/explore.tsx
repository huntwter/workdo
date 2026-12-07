import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SearchBar } from '@/components/domain/SearchBar';
import { WorkerCard } from '@/components/domain/WorkerCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { DEFAULT_CITY_COORDS } from '@/domain/location';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useUserLocation } from '@/providers/LocationProvider';
import { fetchServiceCategories, matchNearbyWorkers } from '@/services/marketplace';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { MatchedWorkerSummary, ServiceCategoryRow } from '@/types/database';

interface ExplorePayload {
  categories: ServiceCategoryRow[];
  workers: MatchedWorkerSummary[];
}

export default function CustomerExploreScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string; categoryId?: string }>();
  const { isConfigured } = useAuth();
  const { selectedLocation } = useUserLocation();

  const [query, setQuery] = useState(params.q ?? '');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    params.categoryId ?? null
  );
  const [cityFilter, setCityFilter] = useState(selectedLocation.city);
  const [minExperience, setMinExperience] = useState<number>(0);
  const [minRating, setMinRating] = useState<number>(0);
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const fetcher = useCallback(async (): Promise<ExplorePayload> => {
    const [cats, matched] = await Promise.all([
      fetchServiceCategories(),
      matchNearbyWorkers({
        categoryId: selectedCategoryId,
        city: cityFilter,
        lat: selectedLocation.coordinates?.latitude ?? null,
        lng: selectedLocation.coordinates?.longitude ?? null,
        minExperience,
        minRating,
        onlineOnly,
        limit: 40,
      }),
    ]);
    return { categories: cats, workers: matched };
  }, [
    cityFilter,
    minExperience,
    minRating,
    onlineOnly,
    selectedCategoryId,
    selectedLocation.coordinates,
  ]);

  const { data, loading, refreshing, error, reload } = useAsyncResource(fetcher, isConfigured);

  useEffect(() => {
    if (isConfigured) {
      reload(false);
    }
  }, [
    cityFilter,
    isConfigured,
    minExperience,
    minRating,
    onlineOnly,
    reload,
    selectedCategoryId,
  ]);

  const categories = data?.categories ?? [];
  const workers = useMemo(() => data?.workers ?? [], [data?.workers]);

  const filteredWorkers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter(
      (w) =>
        w.display_name.toLowerCase().includes(q) ||
        w.bio.toLowerCase().includes(q) ||
        w.working_locality.toLowerCase().includes(q) ||
        w.skills.some((s) => s.toLowerCase().includes(q))
    );
  }, [query, workers]);

  const activeFiltersCount =
    (minExperience > 0 ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (onlineOnly ? 1 : 0) +
    (selectedCategoryId ? 1 : 0);

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.titleRow}>
        <AppText variant="h1">Explore Professionals</AppText>
        {refreshing && !loading ? (
          <ActivityIndicator size="small" color={Colors.primary} />
        ) : null}
      </View>

      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Search by skill, area, or name..."
        onPressFilter={() => setShowFilters((v) => !v)}
        activeFiltersCount={activeFiltersCount}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        <Pressable
          onPress={() => setSelectedCategoryId(null)}
          style={[styles.chip, !selectedCategoryId && styles.chipActive]}
        >
          <AppText variant="caption" color={!selectedCategoryId ? '#FFFFFF' : Colors.text}>
            All Services
          </AppText>
        </Pressable>
        {categories.map((cat) => (
          <Pressable
            key={cat.id}
            onPress={() =>
              setSelectedCategoryId((prev) => (prev === cat.id ? null : cat.id))
            }
            style={[styles.chip, selectedCategoryId === cat.id && styles.chipActive]}
          >
            <AppText
              variant="caption"
              color={selectedCategoryId === cat.id ? '#FFFFFF' : Colors.text}
            >
              {cat.name}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>

      {showFilters ? (
        <Card style={styles.filterPanel}>
          <AppText variant="h3">Filters</AppText>

          <View style={styles.filterGroup}>
            <AppText variant="label" color={Colors.textSecondary}>
              SERVICE AREA / CITY
            </AppText>
            <View style={styles.chipsWrap}>
              {Object.keys(DEFAULT_CITY_COORDS).map((cityName) => (
                <Pressable
                  key={cityName}
                  onPress={() => setCityFilter(cityName)}
                  style={[styles.chip, cityFilter === cityName && styles.chipActive]}
                >
                  <AppText
                    variant="caption"
                    color={cityFilter === cityName ? '#FFFFFF' : Colors.text}
                  >
                    {cityName}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.filterGroup}>
            <AppText variant="label" color={Colors.textSecondary}>
              MINIMUM EXPERIENCE
            </AppText>
            <View style={styles.chipsWrap}>
              {[0, 2, 5, 8].map((yrs) => (
                <Pressable
                  key={yrs}
                  onPress={() => setMinExperience(yrs)}
                  style={[styles.chip, minExperience === yrs && styles.chipActive]}
                >
                  <AppText
                    variant="caption"
                    color={minExperience === yrs ? '#FFFFFF' : Colors.text}
                  >
                    {yrs === 0 ? 'Any' : `${yrs}+ yrs`}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.filterGroup}>
            <AppText variant="label" color={Colors.textSecondary}>
              MINIMUM RATING
            </AppText>
            <View style={styles.chipsWrap}>
              {[0, 3.5, 4.0, 4.5].map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setMinRating(r)}
                  style={[styles.chip, minRating === r && styles.chipActive]}
                >
                  <AppText
                    variant="caption"
                    color={minRating === r ? '#FFFFFF' : Colors.text}
                  >
                    {r === 0 ? 'All' : `${r.toFixed(1)}★+`}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>

          <Pressable onPress={() => setOnlineOnly((v) => !v)} style={styles.toggleRow}>
            <AppText variant="bodyMedium">Available online now only</AppText>
            <View style={[styles.pillToggle, onlineOnly && styles.pillToggleOn]}>
              <AppText variant="label" color={onlineOnly ? '#FFFFFF' : Colors.textSecondary}>
                {onlineOnly ? 'YES' : 'NO'}
              </AppText>
            </View>
          </Pressable>

          <Button
            title="Reset Filters"
            variant="secondary"
            compact
            onPress={() => {
              setSelectedCategoryId(null);
              setMinExperience(0);
              setMinRating(0);
              setOnlineOnly(false);
              setCityFilter(selectedLocation.city);
            }}
          />
        </Card>
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => reload(true)} /> : null}
    </View>
  );

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : filteredWorkers}
        keyExtractor={(item) => item.worker_id}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        renderItem={({ item }) => (
          <WorkerCard
            worker={item}
            onPressProfile={() => router.push(`/worker/${item.worker_id}`)}
            onPressBook={() =>
              router.push({
                pathname: '/booking/create',
                params: {
                  preferredWorkerId: item.worker_id,
                  categoryId: selectedCategoryId ?? undefined,
                },
              })
            }
          />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.stack}>
              <LoadingCardSkeleton />
              <LoadingCardSkeleton />
            </View>
          ) : (
            <EmptyState
              icon="search-outline"
              title="No matching professionals"
              description="Try broadening your filters or create an open service request for nearby workers."
              actionLabel="Create Open Request"
              onAction={() =>
                router.push({
                  pathname: '/booking/create',
                  params: { categoryId: selectedCategoryId ?? undefined },
                })
              }
            />
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenBody: {
    padding: 0,
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl,
  },
  headerBlock: {
    gap: Spacing.md,
    marginBottom: Spacing.xs,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chipsRow: {
    gap: Spacing.sm,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterPanel: {
    gap: Spacing.md,
  },
  filterGroup: {
    gap: Spacing.xs,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.xs,
  },
  pillToggle: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  pillToggleOn: {
    backgroundColor: Colors.primary,
  },
  stack: {
    gap: Spacing.md,
  },
});
