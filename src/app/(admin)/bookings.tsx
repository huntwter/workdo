import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminResolveDispute,
  fetchAdminBookings,
  fetchAdminFinanceData,
} from '@/services/admin';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { BookingRow, DisputeRow } from '@/types/database';

export default function AdminBookingsAndDisputesScreen() {
  const router = useRouter();
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [view, setView] = useState<'bookings' | 'disputes'>('bookings');
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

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

  const load = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    try {
      const [b, fin] = await Promise.all([fetchAdminBookings(), fetchAdminFinanceData()]);
      setBookings(b);
      setDisputes(fin.disputes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load bookings', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isConfigured, showToast]);

  useEffect(() => {
    load();
  }, [load]);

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
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Resolution failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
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

      {loading ? (
        <LoadingCardSkeleton />
      ) : view === 'bookings' ? (
        bookings.length === 0 ? (
          <EmptyState
            icon="clipboard-outline"
            title="No bookings yet"
            description="Customer bookings will appear here."
          />
        ) : (
          <View style={styles.stack}>
            {bookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                perspective="admin"
                onPress={() => router.push(`/booking/${b.id}`)}
              />
            ))}
          </View>
        )
      ) : disputes.length === 0 ? (
        <EmptyState
          icon="checkmark-done-outline"
          title="No disputes"
          description="Contested bookings and customer/worker disputes appear here."
        />
      ) : (
        <View style={styles.stack}>
          {disputes.map((d) => (
            <Card key={d.id} style={styles.card}>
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
          ))}
        </View>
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
  stack: { gap: Spacing.md },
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
