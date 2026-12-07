import { useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { AnimatedSection } from '@/components/ui/AnimatedSection';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { fetchAdminOverviewMetrics } from '@/services/admin';
import { Colors, Spacing } from '@/theme/tokens';

export default function AdminOverviewScreen() {
  const router = useRouter();
  const { isConfigured, switchAppMode } = useAuth();

  const fetcher = useCallback(() => fetchAdminOverviewMetrics(), []);
  const { data: metrics, loading, refreshing, error, reload } = useAsyncResource(
    fetcher,
    isConfigured
  );

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <AnimatedSection index={0}>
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
      </AnimatedSection>

      {error ? <ErrorState message={error} onRetry={() => reload(true)} /> : null}

      {loading ? (
        <LoadingCardSkeleton />
      ) : metrics ? (
        <>
          <AnimatedSection index={1} style={styles.grid}>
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
          </AnimatedSection>

          <AnimatedSection index={2}>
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
          </AnimatedSection>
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
