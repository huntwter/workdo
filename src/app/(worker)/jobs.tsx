import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { BookingCard } from '@/components/domain/BookingCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { isActiveBookingStatus } from '@/domain/bookingStateMachine';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { subscribeToUserMarketplaceRealtime } from '@/services/chat';
import { fetchWorkerBookings } from '@/services/worker';
import { Colors, Radius, Spacing } from '@/theme/tokens';

type JobTab = 'active' | 'upcoming' | 'completed' | 'other';

export default function WorkerJobsScreen() {
  const router = useRouter();
  const { session, isConfigured } = useAuth();
  const [tab, setTab] = useState<JobTab>('active');

  const fetcher = useCallback(() => fetchWorkerBookings(), []);
  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const bookings = data ?? [];

  const uid = session?.user?.id;
  useEffect(() => {
    if (!isConfigured || !uid) return;
    return subscribeToUserMarketplaceRealtime(uid, () => {
      reload(false);
    });
  }, [isConfigured, reload, uid]);

  const filtered = bookings.filter((b) => {
    if (tab === 'active') return isActiveBookingStatus(b.status);
    if (tab === 'upcoming') return b.status === 'CONFIRMED';
    if (tab === 'completed') return b.status === 'COMPLETED';
    return b.status === 'CANCELLED' || b.status === 'DISPUTED';
  });

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : filtered}
        keyExtractor={(job) => job.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <AppText variant="h1">My Jobs</AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabs}
            >
              {(
                [
                  { key: 'active', label: 'Active' },
                  { key: 'upcoming', label: 'Confirmed' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'other', label: 'Cancelled / Disputes' },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => setTab(item.key)}
                  style={[styles.pill, tab === item.key && styles.pillActive]}
                >
                  <AppText
                    variant="bodyMedium"
                    color={tab === item.key ? '#FFFFFF' : Colors.textSecondary}
                  >
                    {item.label}
                  </AppText>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        renderItem={({ item: job }) => (
          <BookingCard
            booking={job}
            perspective="worker"
            onPress={() => router.push(`/booking/${job.id}`)}
          />
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingCardSkeleton />
          ) : (
            <EmptyState
              icon="briefcase-outline"
              title={`No ${tab} jobs`}
              description="Accepted fixed-price jobs and customer-approved quotations will appear here."
            />
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenBody: { padding: 0 },
  listContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  headerBlock: { gap: Spacing.md },
  tabs: { gap: Spacing.sm },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
});
