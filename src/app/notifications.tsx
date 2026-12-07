import { useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet } from 'react-native';
import { NotificationItem } from '@/components/domain/NotificationItem';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { fetchMyNotifications, markNotificationRead } from '@/services/notifications';
import { Colors, Spacing } from '@/theme/tokens';
import type { NotificationRow } from '@/types/database';

export default function NotificationsScreen() {
  const router = useRouter();
  const { isConfigured } = useAuth();

  const fetcher = useCallback(() => fetchMyNotifications(), []);
  const { data, setData, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const items = data ?? [];

  const handlePress = async (item: NotificationRow) => {
    if (!item.read_at) {
      await markNotificationRead(item.id).catch(() => {});
      setData((prev) =>
        (prev ?? []).map((n) =>
          n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n
        )
      );
    }
    const bookingId = item.data_json?.booking_id;
    if (typeof bookingId === 'string') {
      router.push(`/booking/${bookingId}`);
    }
  };

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={<AppText variant="h1">Notifications</AppText>}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        renderItem={({ item }) => (
          <NotificationItem item={item} onPress={() => handlePress(item)} />
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingCardSkeleton />
          ) : (
            <EmptyState
              icon="notifications-off-outline"
              title="You're all caught up"
              description="Booking updates, worker quotes, and payment confirmations appear here."
            />
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenBody: { padding: 0 },
  listContent: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: Spacing.xxxl },
});
