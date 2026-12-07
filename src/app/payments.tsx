import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDateTime } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { fetchCustomerPaymentHistory } from '@/services/payments';
import { Colors, Spacing } from '@/theme/tokens';

export default function PaymentsHistoryScreen() {
  const { isConfigured } = useAuth();
  const fetcher = useCallback(() => fetchCustomerPaymentHistory(), []);
  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const items = data ?? [];

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(tx) => tx.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={<AppText variant="h1">Payment History</AppText>}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        renderItem={({ item: tx }) => (
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <View>
                <AppText variant="h3">{tx.booking?.booking_number ?? 'Booking Payment'}</AppText>
                <AppText variant="caption" color={Colors.textSecondary}>
                  {tx.method.toUpperCase()} • {formatIstDateTime(tx.created_at)}
                </AppText>
              </View>
              <StatusBadge
                label={`${tx.mode.toUpperCase()} • ${tx.status.toUpperCase()}`}
                tone={tx.status === 'captured' ? 'success' : 'error'}
              />
            </View>
            <AppText variant="h2" color={Colors.primary}>
              {formatInrFromPaise(tx.amount_paise, true)}
            </AppText>
            {tx.failure_reason ? (
              <AppText variant="caption" color={Colors.error}>
                {tx.failure_reason}
              </AppText>
            ) : null}
          </Card>
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingCardSkeleton />
          ) : (
            <EmptyState
              icon="card-outline"
              title="No payments recorded"
              description="Your UPI, card, and sandbox verification transactions will appear here."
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
  card: { gap: Spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
});
