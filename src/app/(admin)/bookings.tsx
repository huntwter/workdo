import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { BookingCard } from '@/components/domain/BookingCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatInrFromPaise, rupeesToPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminResolveDispute,
  fetchAdminBookings,
  fetchAdminFinanceData,
} from '@/services/admin';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { DisputeRow } from '@/types/database';

export default function AdminBookingsAndDisputesScreen() {
  const router = useRouter();
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [view, setView] = useState<'bookings' | 'disputes'>('bookings');
  const [search, setSearch] = useState('');

  const [resolving, setResolving] = useState<DisputeRow | null>(null);
  const [resStatus, setResStatus] = useState<
    'resolved_customer' | 'resolved_worker' | 'resolved_split' | 'closed'
  >('resolved_worker');
  const [targetBookingStatus, setTargetBookingStatus] = useState<'COMPLETED' | 'CANCELLED'>(
    'COMPLETED'
  );
  const [refundRs, setRefundRs] = useState('0');
  const [resNotes, setResNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const fetcher = useCallback(async () => {
    const [b, fin] = await Promise.all([fetchAdminBookings(), fetchAdminFinanceData()]);
    return { bookings: b, disputes: fin.disputes };
  }, []);

  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const bookings = useMemo(() => data?.bookings ?? [], [data?.bookings]);
  const disputes = useMemo(() => data?.disputes ?? [], [data?.disputes]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bookings;
    return bookings.filter(
      (b) =>
        b.booking_number.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.status.toLowerCase().includes(q) ||
        (b.worker?.display_name ?? '').toLowerCase().includes(q)
    );
  }, [bookings, search]);

  const handleResolve = async () => {
    if (!resolving) return;
    setSaving(true);
    try {
      await adminResolveDispute({
        disputeId: resolving.id,
        status: resStatus,
        resolutionNotes: resNotes.trim() || 'Resolved by Workdo Admin',
        bookingStatus: targetBookingStatus,
        refundPaise: rupeesToPaise(refundRs || '0'),
      });
      setResolving(null);
      setResNotes('');
      setRefundRs('0');
      showToast('Dispute resolved & logged', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Resolution failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const listHeader = (
    <View style={styles.headerBlock}>
      <AppText variant="h1">Bookings & Disputes</AppText>
      <View style={styles.switchRow}>
        <Pressable
          onPress={() => setView('bookings')}
          style={[styles.tabBtn, view === 'bookings' && styles.tabBtnActive]}
        >
          <AppText variant="bodyMedium" color={view === 'bookings' ? '#FFFFFF' : Colors.text}>
            Bookings ({bookings.length})
          </AppText>
        </Pressable>
        <Pressable
          onPress={() => setView('disputes')}
          style={[styles.tabBtn, view === 'disputes' && styles.tabBtnActive]}
        >
          <AppText variant="bodyMedium" color={view === 'disputes' ? '#FFFFFF' : Colors.text}>
            Disputes ({disputes.length})
          </AppText>
        </Pressable>
      </View>
      {view === 'bookings' ? (
        <Input
          placeholder="Search booking #, city, worker, or status..."
          value={search}
          onChangeText={setSearch}
        />
      ) : null}
    </View>
  );

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      {view === 'bookings' ? (
        <FlatList
          data={loading ? [] : filteredBookings}
          keyExtractor={(b) => b.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => reload(true)}
              tintColor={Colors.primary}
              colors={[Colors.primary]}
            />
          }
          renderItem={({ item: b }) => (
            <BookingCard
              booking={b}
              perspective="admin"
              onPress={() => router.push(`/booking/${b.id}`)}
            />
          )}
          ListEmptyComponent={
            loading ? (
              <LoadingCardSkeleton />
            ) : (
              <EmptyState
                icon="clipboard-outline"
                title="No matching bookings"
                description="Customer bookings will appear here."
              />
            )
          }
        />
      ) : (
        <FlatList
          data={loading ? [] : disputes}
          keyExtractor={(d) => d.id}
          ListHeaderComponent={listHeader}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => reload(true)}
              tintColor={Colors.primary}
              colors={[Colors.primary]}
            />
          }
          renderItem={({ item: d }) => (
            <Card style={styles.card}>
              <View style={styles.rowBetween}>
                <AppText variant="h3">{d.booking?.booking_number ?? 'Disputed Booking'}</AppText>
                <StatusBadge
                  label={d.status.replace('_', ' ').toUpperCase()}
                  tone={d.status === 'open' ? 'error' : 'success'}
                />
              </View>
              <AppText variant="label" color={Colors.accent}>
                Reason: {d.reason_code.replace('_', ' ')}
              </AppText>
              <AppText variant="body" color={Colors.textSecondary}>
                {d.description}
              </AppText>
              {d.booking ? (
                <AppText variant="caption" color={Colors.textMuted}>
                  Order Total: {formatInrFromPaise(d.booking.total_paise)} • Payment:{' '}
                  {d.booking.payment_status}
                </AppText>
              ) : null}
              {d.status === 'open' || d.status === 'under_review' ? (
                <Button title="Resolve Dispute" compact onPress={() => setResolving(d)} />
              ) : (
                <AppText variant="caption" color={Colors.textMuted}>
                  Resolution: {d.resolution_notes}
                </AppText>
              )}
            </Card>
          )}
          ListEmptyComponent={
            loading ? (
              <LoadingCardSkeleton />
            ) : (
              <EmptyState
                icon="checkmark-done-outline"
                title="No disputes"
                description="Contested bookings and customer/worker disputes appear here."
              />
            )
          }
        />
      )}

      <ConfirmationSheet
        visible={Boolean(resolving)}
        title="Resolve Dispute"
        message="This updates the booking state, settlement status, and optional refund in the database."
        confirmLabel="Confirm Resolution"
        destructive
        loading={saving}
        onConfirm={handleResolve}
        onCancel={() => setResolving(null)}
      >
        <View style={styles.chipsWrap}>
          {(
            [
              { k: 'resolved_customer', l: 'Favour Customer' },
              { k: 'resolved_worker', l: 'Favour Worker' },
              { k: 'resolved_split', l: 'Partial / Split' },
            ] as const
          ).map((o) => (
            <Pressable
              key={o.k}
              onPress={() => {
                setResStatus(o.k);
                setTargetBookingStatus(o.k === 'resolved_customer' ? 'CANCELLED' : 'COMPLETED');
              }}
              style={[styles.chip, resStatus === o.k && styles.chipActive]}
            >
              <AppText variant="caption" color={resStatus === o.k ? '#FFFFFF' : Colors.text}>
                {o.l}
              </AppText>
            </Pressable>
          ))}
        </View>
        <Input
          label="Refund Amount (₹, 0 if none)"
          value={refundRs}
          onChangeText={setRefundRs}
          keyboardType="numeric"
        />
        <Input
          label="Resolution Notes"
          value={resNotes}
          onChangeText={setResNotes}
          placeholder="Document final decision..."
        />
      </ConfirmationSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenBody: { padding: 0 },
  listContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  headerBlock: { gap: Spacing.md },
  switchRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    padding: 4,
    borderRadius: Radius.md,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: Colors.primary },
  card: { gap: Spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: { backgroundColor: Colors.primary },
});
