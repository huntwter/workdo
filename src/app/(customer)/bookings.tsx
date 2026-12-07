import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { BookingCard } from '@/components/domain/BookingCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { isActiveBookingStatus } from '@/domain/bookingStateMachine';
import { formatIstDate } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import { subscribeToUserMarketplaceRealtime } from '@/services/chat';
import {
  cancelServiceRequest,
  fetchCustomerBookings,
  fetchCustomerRequests,
  respondToQuote,
} from '@/services/marketplace';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { BookingRow, ServiceRequestRow, WorkerQuoteRow } from '@/types/database';

type FilterTab = 'active' | 'upcoming' | 'requests' | 'completed' | 'cancelled';

type RequestWithQuotes = ServiceRequestRow & { quotes?: WorkerQuoteRow[] };

export default function CustomerBookingsScreen() {
  const router = useRouter();
  const { session, isConfigured } = useAuth();
  const { showToast } = useToast();
  const { triggerHaptic } = usePreferences();

  const [tab, setTab] = useState<FilterTab>('active');
  const [actingQuoteId, setActingQuoteId] = useState<string | null>(null);
  const [cancelTargetReq, setCancelTargetReq] = useState<RequestWithQuotes | null>(null);
  const [cancellingReq, setCancellingReq] = useState(false);

  const fetcher = useCallback(async () => {
    const [b, r] = await Promise.all([fetchCustomerBookings(), fetchCustomerRequests()]);
    return { bookings: b, requests: r };
  }, []);

  const { data, loading, refreshing, error, reload } = useAsyncResource(fetcher, isConfigured);

  const uid = session?.user?.id;
  useEffect(() => {
    if (!isConfigured || !uid) return;
    return subscribeToUserMarketplaceRealtime(uid, () => {
      reload(false);
    });
  }, [isConfigured, reload, uid]);

  const bookings: BookingRow[] = data?.bookings ?? [];
  const requests: RequestWithQuotes[] = data?.requests ?? [];

  const handleQuoteAction = async (quoteId: string, accept: boolean) => {
    setActingQuoteId(quoteId);
    try {
      const res = await respondToQuote(quoteId, accept);
      triggerHaptic(accept ? 'success' : 'selection');
      showToast(
        accept ? 'Quotation accepted! Booking confirmed.' : 'Quotation declined.',
        accept ? 'success' : 'info'
      );
      await reload(false);
      if (accept && res.booking?.id) {
        router.push(`/booking/${res.booking.id}`);
      }
    } catch (err) {
      triggerHaptic('error');
      showToast(err instanceof Error ? err.message : 'Unable to update quotation', 'error');
    } finally {
      setActingQuoteId(null);
    }
  };

  const handleCancelOpenRequest = async () => {
    if (!cancelTargetReq) return;
    setCancellingReq(true);
    try {
      await cancelServiceRequest(cancelTargetReq.id, 'Cancelled by customer');
      setCancelTargetReq(null);
      triggerHaptic('selection');
      showToast('Service request cancelled', 'info');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel request', 'error');
    } finally {
      setCancellingReq(false);
    }
  };

  const filteredBookings = bookings.filter((b) => {
    if (tab === 'active') return isActiveBookingStatus(b.status);
    if (tab === 'upcoming') return b.status === 'CONFIRMED';
    if (tab === 'completed') return b.status === 'COMPLETED';
    if (tab === 'cancelled') return b.status === 'CANCELLED' || b.status === 'DISPUTED';
    return false;
  });

  const openRequests = requests.filter((r) => ['open', 'quoted'].includes(r.status));

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.headerRow}>
        <AppText variant="h1">Your Bookings</AppText>
        <Button title="+ Book" compact onPress={() => router.push('/booking/create')} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
      >
        {(
          [
            { key: 'active', label: 'Active' },
            { key: 'upcoming', label: 'Upcoming' },
            { key: 'requests', label: `Quotes (${openRequests.length})` },
            { key: 'completed', label: 'Completed' },
            { key: 'cancelled', label: 'Cancelled' },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.key}
            onPress={() => setTab(item.key)}
            style={[styles.tabPill, tab === item.key && styles.tabPillActive]}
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

      {error ? <ErrorState message={error} onRetry={() => reload(true)} /> : null}
    </View>
  );

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      {tab === 'requests' ? (
        <FlatList
          data={loading ? [] : openRequests}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => reload(true)}
              tintColor={Colors.primary}
              colors={[Colors.primary]}
            />
          }
          renderItem={({ item: req }) => (
            <Card style={styles.reqCard}>
              <View style={styles.reqTop}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="h3">{req.category?.name ?? 'Service Request'}</AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    {formatIstDate(req.preferred_date)} • {req.preferred_slot}
                  </AppText>
                </View>
                <StatusBadge
                  label={req.status === 'quoted' ? 'Quotes Received' : 'Awaiting Worker'}
                  tone={req.status === 'quoted' ? 'warning' : 'info'}
                  liveDot={req.status === 'quoted'}
                />
              </View>

              <AppText variant="body" color={Colors.textSecondary}>
                {req.problem_description}
              </AppText>

              {(req.quotes ?? []).filter((q) => q.status === 'pending').length > 0 ? (
                <View style={styles.quotesList}>
                  <AppText variant="label" color={Colors.primary}>
                    INCOMING QUOTATIONS
                  </AppText>
                  {(req.quotes ?? [])
                    .filter((q) => q.status === 'pending')
                    .map((q) => (
                      <View key={q.id} style={styles.quoteBox}>
                        <View style={styles.quoteRow}>
                          <AppText variant="bodyMedium">
                            {q.worker?.display_name ?? 'Professional'}
                          </AppText>
                          <AppText variant="h3" color={Colors.primary}>
                            {formatInrFromPaise(q.total_paise)}
                          </AppText>
                        </View>
                        <AppText variant="caption" color={Colors.textSecondary}>
                          Labour {formatInrFromPaise(q.labour_paise)} • Visit{' '}
                          {formatInrFromPaise(q.visit_fee_paise)} • Materials{' '}
                          {formatInrFromPaise(q.materials_paise)}
                        </AppText>
                        {q.notes ? (
                          <AppText variant="caption" color={Colors.text}>
                            {q.notes}
                          </AppText>
                        ) : null}
                        <View style={styles.quoteActions}>
                          <Button
                            title="Decline"
                            variant="secondary"
                            compact
                            loading={actingQuoteId === q.id}
                            onPress={() => handleQuoteAction(q.id, false)}
                            style={{ flex: 1 }}
                          />
                          <Button
                            title="Accept & Book"
                            compact
                            loading={actingQuoteId === q.id}
                            onPress={() => handleQuoteAction(q.id, true)}
                            style={{ flex: 1 }}
                          />
                        </View>
                      </View>
                    ))}
                </View>
              ) : (
                <AppText variant="caption" color={Colors.textMuted}>
                  Sent to {req.matched_worker_ids.length} nearby verified professionals.
                </AppText>
              )}

              <Button
                title="Cancel Request"
                variant="ghost"
                compact
                onPress={() => setCancelTargetReq(req)}
              />
            </Card>
          )}
          ListEmptyComponent={
            loading ? (
              <LoadingCardSkeleton />
            ) : (
              <EmptyState
                icon="document-text-outline"
                title="No open requests or quotes"
                description="Submit a service request to receive fixed-price confirmations or itemized worker quotes."
                actionLabel="Request Service"
                onAction={() => router.push('/booking/create')}
              />
            )
          }
        />
      ) : (
        <FlatList
          data={loading ? [] : filteredBookings}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => reload(true)}
              tintColor={Colors.primary}
              colors={[Colors.primary]}
            />
          }
          renderItem={({ item }) => (
            <BookingCard
              booking={item}
              perspective="customer"
              onPress={() => router.push(`/booking/${item.id}`)}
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
                icon="calendar-clear-outline"
                title={`No ${tab} bookings`}
                description="Your bookings and live status updates will appear here."
                actionLabel="Explore Services"
                onAction={() => router.push('/(customer)/explore')}
              />
            )
          }
        />
      )}

      <ConfirmationSheet
        visible={Boolean(cancelTargetReq)}
        title="Cancel Open Service Request?"
        message="Professionals will no longer be able to accept or quote on this request."
        confirmLabel="Cancel Request"
        destructive
        loading={cancellingReq}
        onConfirm={handleCancelOpenRequest}
        onCancel={() => setCancelTargetReq(null)}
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
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tabs: {
    gap: Spacing.sm,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  stack: {
    gap: Spacing.md,
  },
  reqCard: {
    gap: Spacing.md,
  },
  reqTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  quotesList: {
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  quoteBox: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.xs,
  },
  quoteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  quoteActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
});
