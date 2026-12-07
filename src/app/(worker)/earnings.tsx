import React, { useCallback } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDate } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { fetchWorkerSettlements } from '@/services/worker';
import { Colors, Spacing } from '@/theme/tokens';

export default function WorkerEarningsScreen() {
  const { isConfigured } = useAuth();
  const fetcher = useCallback(() => fetchWorkerSettlements(), []);
  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const settlements = data ?? [];

  const gross = settlements.reduce((a, s) => a + s.gross_paise, 0);
  const commission = settlements.reduce((a, s) => a + s.commission_paise, 0);
  const charges = settlements.reduce(
    (a, s) => a + s.payment_charge_paise + s.tax_paise,
    0
  );
  const net = settlements.reduce((a, s) => a + s.net_payable_paise, 0);
  const pending = settlements
    .filter((s) => s.status === 'pending' || s.status === 'processing')
    .reduce((a, s) => a + s.net_payable_paise, 0);
  const settled = settlements
    .filter((s) => s.status === 'settled')
    .reduce((a, s) => a + s.net_payable_paise, 0);

  const netPct = gross > 0 ? Math.round((net / gross) * 100) : 100;

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : settlements}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <AppText variant="h1">Earnings & Settlements</AppText>

            <Card style={styles.summaryCard}>
              <View style={styles.row}>
                <AppText variant="body" color={Colors.textSecondary}>
                  Gross Service Amount
                </AppText>
                <AppText variant="bodyMedium">{formatInrFromPaise(gross, true)}</AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="body" color={Colors.textSecondary}>
                  Workdo Commission
                </AppText>
                <AppText variant="bodyMedium" color={Colors.error}>
                  -{formatInrFromPaise(commission, true)}
                </AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="body" color={Colors.textSecondary}>
                  Payment Charges & Taxes
                </AppText>
                <AppText variant="bodyMedium" color={Colors.error}>
                  -{formatInrFromPaise(charges, true)}
                </AppText>
              </View>
              {gross > 0 ? (
                <View style={styles.ratioTrack}>
                  <View style={[styles.ratioFill, { width: `${netPct}%` }]} />
                </View>
              ) : null}
              <View style={styles.divider} />
              <View style={styles.row}>
                <AppText variant="h3">Total Net Payable</AppText>
                <AppText variant="h2" color={Colors.primary}>
                  {formatInrFromPaise(net, true)}
                </AppText>
              </View>
              <View style={styles.splitRow}>
                <View style={styles.splitBox}>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    Pending Settlement
                  </AppText>
                  <AppText variant="h3" color={Colors.warning}>
                    {formatInrFromPaise(pending, true)}
                  </AppText>
                </View>
                <View style={styles.splitBox}>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    Completed Payouts
                  </AppText>
                  <AppText variant="h3" color={Colors.success}>
                    {formatInrFromPaise(settled, true)}
                  </AppText>
                </View>
              </View>
            </Card>

            <AppText variant="caption" color={Colors.textMuted}>
              Transaction and settlement records are server-verified and read-only.
            </AppText>
          </View>
        }
        renderItem={({ item: s }) => (
          <Card style={styles.itemCard}>
            <View style={styles.row}>
              <View>
                <AppText variant="h3">
                  {s.booking?.booking_number ?? 'Booking Settlement'}
                </AppText>
                <AppText variant="caption" color={Colors.textSecondary}>
                  {formatIstDate(s.created_at)} • {s.booking?.public_area_label ?? ''}
                </AppText>
              </View>
              <StatusBadge
                label={s.status.toUpperCase()}
                tone={
                  s.status === 'settled'
                    ? 'success'
                    : s.status === 'on_hold' || s.status === 'reversed'
                    ? 'error'
                    : 'warning'
                }
              />
            </View>
            <View style={styles.row}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Gross {formatInrFromPaise(s.gross_paise)} • Fee -
                {formatInrFromPaise(s.commission_paise)}
              </AppText>
              <AppText variant="h3" color={Colors.primary}>
                {formatInrFromPaise(s.net_payable_paise, true)}
              </AppText>
            </View>
            {s.payout_reference ? (
              <AppText variant="caption" color={Colors.textMuted}>
                Payout Ref: {s.payout_reference}
              </AppText>
            ) : null}
          </Card>
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingCardSkeleton />
          ) : (
            <EmptyState
              icon="wallet-outline"
              title="No settlement records yet"
              description="Settlement entries appear automatically once a customer payment is verified."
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
  summaryCard: { gap: Spacing.sm },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ratioTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.errorSoft,
    overflow: 'hidden',
    marginTop: 2,
  },
  ratioFill: {
    height: '100%',
    backgroundColor: Colors.primary,
  },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 4 },
  splitRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm },
  splitBox: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: Spacing.md,
    borderRadius: 10,
    gap: 2,
  },
  itemCard: { gap: Spacing.sm },
});
