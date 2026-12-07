import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { BookingCard } from '@/components/domain/BookingCard';
import { AnimatedSection } from '@/components/ui/AnimatedSection';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { isActiveBookingStatus } from '@/domain/bookingStateMachine';
import { getIstDateKey } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import { subscribeToUserMarketplaceRealtime } from '@/services/chat';
import {
  fetchWorkerBookings,
  fetchWorkerIncomingRequests,
  fetchWorkerSettlements,
  setWorkerOnlineStatus,
} from '@/services/worker';
import { Colors, Radius, Spacing } from '@/theme/tokens';

export default function WorkerHomeScreen() {
  const router = useRouter();
  const { session, userContext, isConfigured, refreshUserContext } = useAuth();
  const { triggerHaptic } = usePreferences();
  const { showToast } = useToast();

  const wp = userContext?.workerProfile;
  const [togglingOnline, setTogglingOnline] = useState(false);

  const fetcher = useCallback(async () => {
    const [reqs, jobs, settles] = await Promise.all([
      fetchWorkerIncomingRequests(),
      fetchWorkerBookings(),
      fetchWorkerSettlements(),
    ]);
    return { reqs, jobs, settles };
  }, []);

  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);

  const uid = session?.user?.id;
  useEffect(() => {
    if (!isConfigured || !uid) return;
    return subscribeToUserMarketplaceRealtime(uid, () => {
      reload(false);
    });
  }, [isConfigured, reload, uid]);

  const requests = data?.reqs ?? [];
  const bookings = data?.jobs ?? [];
  const settlements = data?.settles ?? [];

  const handleToggleOnline = async (nextVal: boolean) => {
    if (!wp) return;
    if (wp.verification_status !== 'approved' && nextVal) {
      triggerHaptic('warning');
      showToast('Account must be approved by Workdo Admin before going online', 'warning');
      return;
    }
    setTogglingOnline(true);
    try {
      await setWorkerOnlineStatus(nextVal);
      await refreshUserContext();
      triggerHaptic(nextVal ? 'success' : 'selection');
      showToast(nextVal ? 'You are now Online for new requests' : 'You are now Offline', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update status', 'error');
    } finally {
      setTogglingOnline(false);
    }
  };

  const activeJobs = bookings.filter((b) => isActiveBookingStatus(b.status));
  const upcomingJobs = bookings.filter((b) => b.status === 'CONFIRMED');
  const todayIstKey = getIstDateKey();
  const todayEarningsPaise = settlements
    .filter((s) => getIstDateKey(s.created_at) === todayIstKey)
    .reduce((acc, s) => acc + s.net_payable_paise, 0);
  const totalEarningsPaise = settlements.reduce((acc, s) => acc + s.net_payable_paise, 0);
  const pendingSettlementPaise = settlements
    .filter((s) => s.status === 'pending' || s.status === 'processing')
    .reduce((acc, s) => acc + s.net_payable_paise, 0);

  const verTone =
    wp?.verification_status === 'approved'
      ? 'success'
      : wp?.verification_status === 'rejected' || wp?.verification_status === 'suspended'
      ? 'error'
      : 'warning';

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        refreshUserContext();
        reload(true);
      }}
    >
      <AnimatedSection index={0}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <AppText variant="label" color={Colors.primary}>
              WORKDO PARTNER
            </AppText>
            <AppText variant="h1">{wp?.display_name ?? 'Professional'}</AppText>
          </View>
          <View
            style={[
              styles.onlineBox,
              wp?.is_online ? styles.onlineBoxActive : undefined,
            ]}
          >
            <AppText
              variant="label"
              color={wp?.is_online ? Colors.success : Colors.textMuted}
            >
              {wp?.is_online ? 'ONLINE' : 'OFFLINE'}
            </AppText>
            <Switch
              value={Boolean(wp?.is_online)}
              onValueChange={handleToggleOnline}
              disabled={togglingOnline}
              trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
              thumbColor={wp?.is_online ? Colors.primary : '#FFFFFF'}
            />
          </View>
        </View>
      </AnimatedSection>

      {/* Verification & Profile Completion Banner */}
      <AnimatedSection index={1}>
        {wp ? (
          <Card
            variant={wp.verification_status === 'approved' ? 'default' : 'muted'}
            style={styles.statusCard}
          >
            <View style={styles.statusTop}>
              <StatusBadge
                label={`Verification: ${wp.verification_status.replace('_', ' ').toUpperCase()}`}
                tone={verTone}
              />
              <AppText variant="label" color={Colors.textSecondary}>
                Profile {wp.profile_completion_pct}%
              </AppText>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[styles.progressFill, { width: `${wp.profile_completion_pct}%` }]}
              />
            </View>

            {wp.verification_status !== 'approved' ? (
              <AppText variant="caption" color={Colors.textSecondary}>
                {wp.verification_notes ||
                  'Upload your ID/skill documents in Profile so Workdo administrators can approve your account.'}
              </AppText>
            ) : null}
          </Card>
        ) : (
          <EmptyState
            icon="person-add-outline"
            title="Finish worker registration"
            description="Complete your worker onboarding profile to start receiving nearby service requests."
            actionLabel="Complete Onboarding"
            onAction={() => router.push('/worker-onboarding')}
          />
        )}
      </AnimatedSection>

      {/* Earnings & Rating Metrics Grid */}
      <AnimatedSection index={2} style={styles.metricsGrid}>
        <Card style={styles.metricCard}>
          <AppText variant="caption" color={Colors.textSecondary}>
            Today&apos;s Net
          </AppText>
          <AppText variant="h2" color={Colors.primary}>
            {formatInrFromPaise(todayEarningsPaise)}
          </AppText>
        </Card>
        <Card style={styles.metricCard}>
          <AppText variant="caption" color={Colors.textSecondary}>
            Total Net
          </AppText>
          <AppText variant="h2">{formatInrFromPaise(totalEarningsPaise)}</AppText>
        </Card>
        <Card style={styles.metricCard}>
          <AppText variant="caption" color={Colors.textSecondary}>
            Pending Payout
          </AppText>
          <AppText variant="h2" color={Colors.accent}>
            {formatInrFromPaise(pendingSettlementPaise)}
          </AppText>
        </Card>
        <Card style={styles.metricCard}>
          <AppText variant="caption" color={Colors.textSecondary}>
            Customer Rating
          </AppText>
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={16} color={Colors.accent} />
            <AppText variant="h2">
              {(wp?.total_reviews ?? 0) > 0
                ? `${Number(wp?.avg_rating ?? 0).toFixed(1)}`
                : 'New'}
            </AppText>
          </View>
        </Card>
      </AnimatedSection>

      {/* New Requests Callout */}
      <AnimatedSection index={3}>
        <Card
          variant="tinted"
          onPress={() => router.push('/(worker)/requests')}
          style={styles.requestsCallout}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="h3">New Work Requests ({requests.length})</AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              Accept fixed-price jobs or send itemized inspection quotes.
            </AppText>
          </View>
          <Button
            title="View"
            compact
            onPress={() => router.push('/(worker)/requests')}
          />
        </Card>
      </AnimatedSection>

      {/* Active & Upcoming Jobs */}
      <AnimatedSection index={4} style={styles.section}>
        <AppText variant="h2">Active & Upcoming Jobs</AppText>
        {loading ? (
          <LoadingCardSkeleton />
        ) : activeJobs.length === 0 && upcomingJobs.length === 0 ? (
          <EmptyState
            icon="briefcase-outline"
            title="No active jobs right now"
            description="Check incoming requests or toggle your status Online to get matched."
            actionLabel="Browse Requests"
            onAction={() => router.push('/(worker)/requests')}
          />
        ) : (
          <View style={styles.stack}>
            {activeJobs.map((job) => (
              <BookingCard
                key={job.id}
                booking={job}
                perspective="worker"
                onPress={() => router.push(`/booking/${job.id}`)}
              />
            ))}
          </View>
        )}
      </AnimatedSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  onlineBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
  },
  onlineBoxActive: {
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primarySoft,
  },
  statusCard: {
    gap: Spacing.sm,
  },
  statusTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressTrack: {
    height: 6,
    backgroundColor: Colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.primary,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  metricCard: {
    width: '48.5%',
    gap: 4,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  requestsCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  section: {
    gap: Spacing.md,
  },
  stack: {
    gap: Spacing.md,
  },
});
