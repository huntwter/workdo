import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAuth } from '@/providers/AuthProvider';
import {
  type AdminOverviewMetrics,
  fetchAdminOverviewMetrics,
} from '@/services/admin';
import { Colors, Spacing } from '@/theme/tokens';

export default function AdminOverviewScreen() {
  const router = useRouter();
  const { isConfigured, switchAppMode } = useAuth();
  const [metrics, setMetrics] = useState<AdminOverviewMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    setErrorMsg(null);
    try {
      const m = await fetchAdminOverviewMetrics();
      setMetrics(m);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin metrics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isConfigured]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <View style={styles.header}>
        <View>
          <AppText variant="label" color={Colors.primary}>
            WORKDO ADMIN CONSOLE
          </AppText>
          <AppText variant="h1">Marketplace Overview</AppText>
        </View>
        <Button
          title="Customer View"
          variant="outline"
          compact
          onPress={async () => {
            await switchAppMode('customer');
            router.replace('/(customer)');
          }}
        />
      </View>

      {errorMsg ? <ErrorState message={errorMsg} onRetry={load} /> : null}

      {loading ? (
        <LoadingCardSkeleton />
      ) : metrics ? (
        <>
          <View style={styles.grid}>
            <Card style={styles.tile} onPress={() => router.push('/(admin)/workers')}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Pending Verifications
              </AppText>
              <AppText variant="display" color={Colors.warning}>
                {metrics.pendingVerifications}
              </AppText>
            </Card>
            <Card style={styles.tile} onPress={() => router.push('/(admin)/bookings')}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Open Disputes
              </AppText>
              <AppText variant="display" color={Colors.error}>
                {metrics.openDisputes}
              </AppText>
            </Card>
            <Card style={styles.tile} onPress={() => router.push('/(admin)/users')}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Registered Users
              </AppText>
              <AppText variant="display">{metrics.totalUsers}</AppText>
            </Card>
            <Card style={styles.tile} onPress={() => router.push('/(admin)/workers')}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Total Workers
              </AppText>
              <AppText variant="display">{metrics.totalWorkers}</AppText>
            </Card>
            <Card style={styles.tile}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Active Bookings
              </AppText>
              <AppText variant="h1" color={Colors.primary}>
                {metrics.activeBookings}
              </AppText>
            </Card>
            <Card style={styles.tile}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Completed Jobs
              </AppText>
              <AppText variant="h1">{metrics.completedBookings}</AppText>
            </Card>
          </View>

          <Card style={styles.financeCard}>
            <AppText variant="h3">Actual Financial Totals</AppText>
            <View style={styles.row}>
              <AppText variant="body" color={Colors.textSecondary}>
                Gross Paid Volume
              </AppText>
              <AppText variant="h3">{formatInrFromPaise(metrics.grossPaidPaise, true)}</AppText>
            </View>
            <View style={styles.row}>
              <AppText variant="body" color={Colors.textSecondary}>
                Workdo Commission Earned
              </AppText>
              <AppText variant="h3" color={Colors.primary}>
                {formatInrFromPaise(metrics.totalCommissionPaise, true)}
              </AppText>
            </View>
            <View style={styles.row}>
              <AppText variant="body" color={Colors.textSecondary}>
                Pending Worker Settlements
              </AppText>
              <AppText variant="h3" color={Colors.warning}>
                {formatInrFromPaise(metrics.pendingSettlementsPaise, true)}
              </AppText>
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tile: {
    width: '48.5%',
    gap: 4,
  },
  financeCard: {
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
