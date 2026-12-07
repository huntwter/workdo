import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookingProgressStepper } from '@/components/domain/BookingProgressStepper';
import { PriceBreakdown } from '@/components/domain/PriceBreakdown';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import {
  BOOKING_STATUS_META,
  getAllowedNextTransitions,
  isActiveBookingStatus,
  PAYMENT_STATUS_META,
} from '@/domain/bookingStateMachine';
import { formatIstDate, formatIstDateTime, getIstDateKey, getIstOffsetDate } from '@/domain/i18n';
import { formatInrFromPaise, rupeesToPaise } from '@/domain/pricing';
import { createIdempotencyKey } from '@/domain/validation';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import { subscribeToBookingRealtime } from '@/services/chat';
import {
  fetchBookingDetails,
  raiseBookingDispute,
  respondToQuote,
  submitBookingReview,
  transitionBookingStatus,
} from '@/services/marketplace';
import {
  createPaymentOrder,
  type CreatePaymentOrderResponse,
  verifyPaymentOrder,
} from '@/services/payments';
import { submitWorkerQuote } from '@/services/worker';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { BookingStatus } from '@/types/database';

const RESCHEDULE_SLOTS = [
  '08:00 AM - 10:00 AM',
  '10:00 AM - 12:00 PM',
  '12:00 PM - 03:00 PM',
  '03:00 PM - 06:00 PM',
  '06:00 PM - 08:00 PM',
];

export default function BookingDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, activeMode } = useAuth();
  const { triggerHaptic } = usePreferences();
  const { showToast } = useToast();

  const [acting, setActing] = useState(false);
  const [otpInput, setOtpInput] = useState('');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(() => getIstOffsetDate(0));
  const [showRescheduleDatePicker, setShowRescheduleDatePicker] = useState(false);
  const [rescheduleSlot, setRescheduleSlot] = useState(RESCHEDULE_SLOTS[1]);

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState<
    'incomplete_work' | 'overcharged' | 'quality_issue'
  >('incomplete_work');
  const [disputeDesc, setDisputeDesc] = useState('');

  const [addWorkOpen, setAddWorkOpen] = useState(false);
  const [addLabourRs, setAddLabourRs] = useState('250');
  const [addMaterialsRs, setAddMaterialsRs] = useState('0');
  const [addNotes, setAddNotes] = useState('');

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paymentOrderData, setPaymentOrderData] = useState<CreatePaymentOrderResponse | null>(
    null
  );
  const [payMethod, setPayMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [livePaymentId, setLivePaymentId] = useState('');
  const [liveSignature, setLiveSignature] = useState('');
  const [paying, setPaying] = useState(false);
  const [paymentOutcomeMessage, setPaymentOutcomeMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const payCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (payCloseTimerRef.current) {
        clearTimeout(payCloseTimerRef.current);
      }
    };
  }, []);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const fetcher = useCallback(async () => {
    if (!id) throw new Error('Missing booking ID');
    return fetchBookingDetails(id);
  }, [id]);

  const { data, loading, refreshing, error, reload } = useAsyncResource(fetcher, Boolean(id));

  useEffect(() => {
    if (!id) return;
    return subscribeToBookingRealtime(id, {
      onBookingUpdate: () => {
        reload(false);
      },
    });
  }, [id, reload]);

  if (loading) {
    return (
      <Screen>
        <LoadingCardSkeleton />
        <LoadingCardSkeleton />
      </Screen>
    );
  }

  if (error || !data?.booking) {
    return (
      <Screen>
        <ErrorState message={error ?? 'Booking not found'} onRetry={() => reload(true)} />
      </Screen>
    );
  }

  const {
    booking,
    privateDetails,
    customerOtp,
    problemDescription,
    photoUrls,
    events,
    quotes,
    review,
    disputes,
  } = data;
  const uid = session?.user?.id;
  const userPerspectiveRole =
    activeMode === 'admin'
      ? 'admin'
      : booking.worker_id === uid
      ? 'worker'
      : 'customer';

  const statusMeta = BOOKING_STATUS_META[booking.status];
  const payMeta = PAYMENT_STATUS_META[booking.payment_status];
  const nextTransitions = getAllowedNextTransitions(booking.status, userPerspectiveRole);
  const pendingAdditionalQuotes = quotes.filter((q) => q.status === 'additional_pending');

  const handleTransition = async (next: BookingStatus, note?: string) => {
    setActing(true);
    try {
      await transitionBookingStatus(booking.id, next, {
        note,
        otp: next === 'COMPLETED' ? otpInput.trim() || undefined : undefined,
      });
      triggerHaptic(next === 'COMPLETED' ? 'success' : 'selection');
      showToast(`Status updated to ${BOOKING_STATUS_META[next].label}`, 'success');
      setCancelOpen(false);
      await reload(false);
    } catch (err) {
      triggerHaptic('error');
      showToast(err instanceof Error ? err.message : 'Unable to update booking', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleReschedule = async () => {
    setActing(true);
    try {
      const isoDate = getIstDateKey(rescheduleDate);
      await transitionBookingStatus(booking.id, 'CONFIRMED', {
        note: `Rescheduled to ${isoDate} (${rescheduleSlot})`,
        rescheduleDate: isoDate,
        rescheduleSlot,
      });
      setRescheduleOpen(false);
      triggerHaptic('success');
      showToast('Booking rescheduled', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to reschedule booking', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleOpenPayment = async () => {
    if (payCloseTimerRef.current) {
      clearTimeout(payCloseTimerRef.current);
      payCloseTimerRef.current = null;
    }
    setPaying(true);
    setPaymentOutcomeMessage(null);
    setLivePaymentId('');
    setLiveSignature('');
    try {
      const res = await createPaymentOrder(
        booking.id,
        createIdempotencyKey(`pay_${booking.id.slice(0, 6)}`)
      );
      setPaymentOrderData(res);
      setPayModalOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not initiate payment order', 'error');
    } finally {
      setPaying(false);
    }
  };

  const handleVerifyPayment = async (outcome: 'succeed' | 'fail') => {
    if (!paymentOrderData) return;
    if (paymentOrderData.liveConfigured && (!livePaymentId.trim() || !liveSignature.trim())) {
      setPaymentOutcomeMessage({
        tone: 'error',
        text: 'Enter the Razorpay Payment ID and HMAC Signature returned by Checkout to verify.',
      });
      return;
    }
    setPaying(true);
    setPaymentOutcomeMessage(null);
    try {
      const res = await verifyPaymentOrder({
        paymentOrderId: paymentOrderData.order.id,
        method: paymentOrderData.liveConfigured ? payMethod : 'sandbox',
        sandboxOutcome: outcome,
        razorpayOrderId: paymentOrderData.liveConfigured
          ? paymentOrderData.order.provider_order_id ?? undefined
          : undefined,
        razorpayPaymentId: paymentOrderData.liveConfigured ? livePaymentId.trim() : undefined,
        razorpaySignature: paymentOrderData.liveConfigured ? liveSignature.trim() : undefined,
      });
      if (res.verified) {
        triggerHaptic('success');
        setPaymentOutcomeMessage({
          tone: 'success',
          text:
            res.mode === 'sandbox'
              ? 'Sandbox test payment verified and settlement queued.'
              : 'Payment verified successfully.',
        });
        await reload(false);
        if (payCloseTimerRef.current) {
          clearTimeout(payCloseTimerRef.current);
        }
        payCloseTimerRef.current = setTimeout(() => {
          setPayModalOpen(false);
          payCloseTimerRef.current = null;
        }, 900);
      } else {
        triggerHaptic('error');
        setPaymentOutcomeMessage({
          tone: 'error',
          text: res.error ?? 'Payment verification failed.',
        });
        await reload(false);
      }
    } catch (err) {
      triggerHaptic('error');
      setPaymentOutcomeMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Payment verification failed.',
      });
    } finally {
      setPaying(false);
    }
  };

  const handleSubmitAdditionalWork = async () => {
    setActing(true);
    try {
      await submitWorkerQuote({
        requestId: booking.request_id,
        bookingId: booking.id,
        isAdditionalWork: true,
        labourPaise: rupeesToPaise(addLabourRs || '0'),
        visitFeePaise: 0,
        materialsPaise: rupeesToPaise(addMaterialsRs || '0'),
        additionalPaise: 0,
        notes: addNotes.trim() || 'Additional repair work requested',
      });
      setAddWorkOpen(false);
      setAddNotes('');
      triggerHaptic('selection');
      showToast('Additional work quote sent for customer approval', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send additional quote', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleReviewSubmit = async () => {
    setActing(true);
    try {
      await submitBookingReview(booking.id, reviewRating, reviewComment);
      triggerHaptic('success');
      showToast('Thank you for rating!', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit review', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleDisputeSubmit = async () => {
    if (disputeDesc.trim().length < 10) {
      showToast('Describe the issue (minimum 10 characters)', 'error');
      return;
    }
    setActing(true);
    try {
      await raiseBookingDispute(booking.id, disputeReason, disputeDesc);
      setDisputeOpen(false);
      setDisputeDesc('');
      triggerHaptic('warning');
      showToast('Dispute opened and escalated to Workdo Admin', 'warning');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to raise dispute', 'error');
    } finally {
      setActing(false);
    }
  };

  return (
    <Screen keyboardAware refreshing={refreshing} onRefresh={() => reload(true)}>
      {/* Header Summary Card + Animated Progress Stepper */}
      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <View>
            <AppText variant="label" color={Colors.textMuted}>
              {booking.booking_number}
            </AppText>
            <AppText variant="h1">{booking.category?.name ?? 'Service Booking'}</AppText>
          </View>
          <StatusBadge
            label={statusMeta.label}
            tone={statusMeta.tone}
            liveDot={isActiveBookingStatus(booking.status)}
          />
        </View>

        <BookingProgressStepper status={booking.status} />

        <View style={styles.rowBetween}>
          <AppText variant="body" color={Colors.textSecondary}>
            {userPerspectiveRole === 'worker'
              ? `Customer: ${booking.customer?.full_name ?? 'Customer'}`
              : `Professional: ${booking.worker?.display_name ?? 'Professional'}`}
          </AppText>
          <StatusBadge label={payMeta.label} tone={payMeta.tone} />
        </View>

        <AppText variant="caption" color={Colors.textSecondary}>
          Scheduled: {formatIstDate(booking.scheduled_date)} • {booking.scheduled_slot}
        </AppText>

        <View style={styles.btnRow}>
          <Button
            title="Booking Chat"
            variant="outline"
            onPress={() => router.push(`/booking/${booking.id}/chat`)}
            leftIcon={<Ionicons name="chatbubbles-outline" size={18} color={Colors.primary} />}
            style={{ flex: 1 }}
          />
          {booking.status === 'CONFIRMED' ? (
            <Button
              title="Reschedule"
              variant="secondary"
              onPress={() => {
                setRescheduleSlot(booking.scheduled_slot);
                setRescheduleOpen(true);
              }}
              leftIcon={<Ionicons name="calendar-outline" size={18} color={Colors.text} />}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </Card>

      {/* Address & Completion OTP Security Card */}
      <Card style={styles.card}>
        <AppText variant="h3">Service Address & Confirmation</AppText>
        {privateDetails ? (
          <>
            <AppText variant="body">
              {privateDetails.full_address_json.address_line1},{' '}
              {privateDetails.full_address_json.locality},{' '}
              {privateDetails.full_address_json.city} -{' '}
              {privateDetails.full_address_json.pin_code}
            </AppText>
            {privateDetails.full_address_json.landmark ? (
              <AppText variant="caption" color={Colors.textSecondary}>
                Landmark: {privateDetails.full_address_json.landmark}
              </AppText>
            ) : null}
            {userPerspectiveRole === 'customer' && customerOtp ? (
              <View style={styles.otpBox}>
                <AppText variant="label" color={Colors.primary}>
                  COMPLETION OTP (SHARE ONLY WHEN WORK IS DONE)
                </AppText>
                <AppText variant="h1" color={Colors.primary}>
                  {customerOtp}
                </AppText>
              </View>
            ) : null}
          </>
        ) : (
          <AppText variant="caption" color={Colors.textSecondary}>
            Area: {booking.public_area_label}. Exact address unlocks once booking is confirmed.
          </AppText>
        )}
      </Card>

      {problemDescription || photoUrls.length > 0 ? (
        <Card style={styles.card}>
          <AppText variant="h3">Problem Details & Photos</AppText>
          {problemDescription ? (
            <AppText variant="body" color={Colors.textSecondary}>
              {problemDescription}
            </AppText>
          ) : null}
          {photoUrls.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
              {photoUrls.map((uri) => (
                <Image
                  key={uri}
                  source={{ uri }}
                  style={{ width: 92, height: 92, borderRadius: Radius.md, backgroundColor: Colors.surfaceMuted }}
                />
              ))}
            </ScrollView>
          ) : null}
        </Card>
      ) : null}

      {/* Pending Additional Work Quotes */}
      {pendingAdditionalQuotes.map((q) => (
        <Card key={q.id} variant="tinted" style={styles.card}>
          <AppText variant="h3">Additional Work Estimate</AppText>
          <AppText variant="body">{q.notes}</AppText>
          <AppText variant="h2" color={Colors.primary}>
            +{formatInrFromPaise(q.total_paise)}
          </AppText>
          {userPerspectiveRole === 'customer' ? (
            <View style={styles.btnRow}>
              <Button
                title="Decline"
                variant="secondary"
                compact
                onPress={() => respondToQuote(q.id, false).then(() => reload(false))}
                style={{ flex: 1 }}
              />
              <Button
                title="Approve Extra Work"
                compact
                haptic="success"
                onPress={() => respondToQuote(q.id, true).then(() => reload(false))}
                style={{ flex: 2 }}
              />
            </View>
          ) : (
            <AppText variant="caption" color={Colors.textSecondary}>
              Waiting for customer approval before extra work becomes billable.
            </AppText>
          )}
        </Card>
      ))}

      {/* Price & Invoice Breakdown */}
      <PriceBreakdown
        labourPaise={booking.labour_paise}
        visitFeePaise={booking.visit_fee_paise}
        materialsPaise={booking.materials_paise}
        additionalPaise={booking.additional_paise}
        totalPaise={booking.total_paise}
        commissionRateBps={booking.commission_rate_bps}
        commissionPaise={booking.commission_paise}
        paymentFeePaise={booking.payment_fee_paise}
        taxPaise={booking.tax_paise}
        workerNetPaise={booking.worker_net_paise}
        showWorkerDeductions={userPerspectiveRole !== 'customer'}
      />

      {/* Customer Payment Action */}
      {userPerspectiveRole === 'customer' &&
      booking.payment_status !== 'paid' &&
      ['CONFIRMED', 'AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED'].includes(booking.status) &&
      booking.total_paise > 0 ? (
        <Button
          title={`Pay ${formatInrFromPaise(booking.total_paise)} (UPI / Card / Sandbox)`}
          onPress={handleOpenPayment}
          loading={paying}
          haptic="selection"
        />
      ) : null}

      {/* Customer Completion Confirmation */}
      {userPerspectiveRole === 'customer' &&
      booking.status === 'AWAITING_CUSTOMER_CONFIRMATION' ? (
        <Card variant="tinted" style={styles.card}>
          <AppText variant="h3">Confirm Job Completion</AppText>
          <AppText variant="caption" color={Colors.textSecondary}>
            Verify the work is completed satisfactorily. Enter the 4-digit completion OTP or confirm directly.
          </AppText>
          <Input
            label="4-Digit Completion OTP (Optional)"
            value={otpInput}
            onChangeText={setOtpInput}
            keyboardType="number-pad"
            maxLength={4}
            placeholder={customerOtp ?? 'e.g. 4821'}
          />
          <Button
            title="Confirm Work Completed"
            onPress={() => handleTransition('COMPLETED', 'Customer confirmed completion')}
            loading={acting}
            haptic="success"
          />
        </Card>
      ) : null}

      {/* Role-Specific Action Controls */}
      <Card style={styles.card}>
        <AppText variant="h3">Actions</AppText>
        <View style={styles.btnStack}>
          {nextTransitions
            .filter(
              (t) =>
                t.next !== 'CANCELLED' &&
                t.next !== 'DISPUTED' &&
                !(userPerspectiveRole === 'customer' && t.next === 'COMPLETED')
            )
            .map((rule) => (
              <Button
                key={rule.next}
                title={rule.label}
                onPress={() => handleTransition(rule.next)}
                loading={acting}
                haptic="selection"
              />
            ))}

          {userPerspectiveRole === 'worker' &&
          ['ARRIVED', 'IN_PROGRESS'].includes(booking.status) ? (
            <Button
              title="Request Additional Work Quote"
              variant="outline"
              onPress={() => setAddWorkOpen(true)}
            />
          ) : null}

          {nextTransitions.some((t) => t.next === 'CANCELLED') ? (
            <Button
              title="Cancel Booking"
              variant="secondary"
              onPress={() => setCancelOpen(true)}
            />
          ) : null}

          {nextTransitions.some((t) => t.next === 'DISPUTED') ? (
            <Button
              title="Raise a Dispute"
              variant="danger"
              onPress={() => setDisputeOpen(true)}
            />
          ) : null}
        </View>
      </Card>

      {/* Customer Review Form once COMPLETED */}
      {userPerspectiveRole === 'customer' && booking.status === 'COMPLETED' && !review ? (
        <Card style={styles.card}>
          <AppText variant="h3">Rate this Professional</AppText>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((star) => (
              <Pressable key={star} onPress={() => setReviewRating(star)} hitSlop={8}>
                <Ionicons
                  name={star <= reviewRating ? 'star' : 'star-outline'}
                  size={28}
                  color={Colors.accent}
                />
              </Pressable>
            ))}
          </View>
          <Input
            label="Review Comment"
            placeholder="Share punctuality, quality, and pricing feedback..."
            value={reviewComment}
            onChangeText={setReviewComment}
            multiline
          />
          <Button
            title="Submit Review"
            onPress={handleReviewSubmit}
            loading={acting}
            haptic="success"
          />
        </Card>
      ) : review ? (
        <Card style={styles.card}>
          <AppText variant="h3">Your Review ({review.rating}/5 ★)</AppText>
          <AppText variant="body" color={Colors.textSecondary}>
            {review.comment || 'Rated without comment.'}
          </AppText>
        </Card>
      ) : null}

      {/* Disputes Summary */}
      {disputes.length > 0 ? (
        <Card style={styles.card}>
          <AppText variant="h3">Dispute History</AppText>
          {disputes.map((d) => (
            <View key={d.id} style={styles.eventItem}>
              <AppText variant="bodyMedium">
                {d.reason_code.replace('_', ' ')} • {d.status.toUpperCase()}
              </AppText>
              <AppText variant="caption" color={Colors.textSecondary}>
                {d.description}
              </AppText>
            </View>
          ))}
        </Card>
      ) : null}

      {/* State Transition Audit Trail */}
      <Card style={styles.card}>
        <AppText variant="h3">Booking Status Timeline</AppText>
        {events.map((evt) => (
          <View key={evt.id} style={styles.eventItem}>
            <AppText variant="bodyMedium">
              {BOOKING_STATUS_META[evt.new_status]?.label ?? evt.new_status}
            </AppText>
            <AppText variant="caption" color={Colors.textMuted}>
              {formatIstDateTime(evt.created_at)} {evt.actor_role ? `• ${evt.actor_role}` : ''}
              {evt.note ? ` — ${evt.note}` : ''}
            </AppText>
          </View>
        ))}
      </Card>

      {/* Reschedule Sheet */}
      <ConfirmationSheet
        visible={rescheduleOpen}
        title="Reschedule Booking"
        message="Choose a new preferred date and time slot (IST)."
        confirmLabel="Confirm New Time"
        loading={acting}
        onConfirm={handleReschedule}
        onCancel={() => setRescheduleOpen(false)}
      >
        <View style={styles.chipsWrap}>
          {[
            { label: 'Today', offset: 0 },
            { label: 'Tomorrow', offset: 1 },
            { label: '+2 Days', offset: 2 },
          ].map((opt) => {
            const d = getIstOffsetDate(opt.offset);
            const active = getIstDateKey(rescheduleDate) === getIstDateKey(d);
            return (
              <Pressable
                key={opt.label}
                onPress={() => setRescheduleDate(d)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <AppText variant="caption" color={active ? '#FFFFFF' : Colors.text}>
                  {opt.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <Button
          title={`Date: ${formatIstDate(getIstDateKey(rescheduleDate))}`}
          variant="outline"
          compact
          onPress={() => setShowRescheduleDatePicker(true)}
        />
        {showRescheduleDatePicker && Platform.OS !== 'web' ? (
          <DateTimePicker
            value={rescheduleDate}
            mode="date"
            minimumDate={getIstOffsetDate(0)}
            onChange={(_e, d) => {
              setShowRescheduleDatePicker(Platform.OS === 'ios');
              if (d) setRescheduleDate(d);
            }}
          />
        ) : null}
        <View style={styles.chipsWrap}>
          {RESCHEDULE_SLOTS.map((slot) => (
            <Pressable
              key={slot}
              onPress={() => setRescheduleSlot(slot)}
              style={[styles.chip, rescheduleSlot === slot && styles.chipActive]}
            >
              <AppText variant="caption" color={rescheduleSlot === slot ? '#FFFFFF' : Colors.text}>
                {slot}
              </AppText>
            </Pressable>
          ))}
        </View>
      </ConfirmationSheet>

      {/* Cancel Sheet */}
      <ConfirmationSheet
        visible={cancelOpen}
        title="Cancel this Booking?"
        message="This will update the booking to Cancelled and notify the other participant."
        confirmLabel="Confirm Cancellation"
        destructive
        loading={acting}
        onConfirm={() => handleTransition('CANCELLED', cancelReason.trim() || 'Cancelled by user')}
        onCancel={() => setCancelOpen(false)}
      >
        <Input
          label="Cancellation Reason"
          value={cancelReason}
          onChangeText={setCancelReason}
          placeholder="Optional reason..."
        />
      </ConfirmationSheet>

      {/* Dispute Sheet */}
      <ConfirmationSheet
        visible={disputeOpen}
        title="Raise a Booking Dispute"
        message="An administrator will review completion, chat logs, and invoice before finalizing settlement."
        confirmLabel="Submit Dispute"
        destructive
        loading={acting}
        onConfirm={handleDisputeSubmit}
        onCancel={() => setDisputeOpen(false)}
      >
        <View style={styles.chipsWrap}>
          {(
            [
              { k: 'incomplete_work', l: 'Incomplete Work' },
              { k: 'overcharged', l: 'Charge Contested' },
              { k: 'quality_issue', l: 'Quality Issue' },
            ] as const
          ).map((r) => (
            <Pressable
              key={r.k}
              onPress={() => setDisputeReason(r.k)}
              style={[styles.chip, disputeReason === r.k && styles.chipActive]}
            >
              <AppText variant="caption" color={disputeReason === r.k ? '#FFFFFF' : Colors.text}>
                {r.l}
              </AppText>
            </Pressable>
          ))}
        </View>
        <Input
          label="Issue Details"
          value={disputeDesc}
          onChangeText={setDisputeDesc}
          multiline
          placeholder="Explain clearly what happened..."
        />
      </ConfirmationSheet>

      {/* Worker Additional Work Modal */}
      <ConfirmationSheet
        visible={addWorkOpen}
        title="Additional Work Estimate"
        message="Customer must approve this extra estimate before it is added to the invoice."
        confirmLabel="Send for Approval"
        loading={acting}
        onConfirm={handleSubmitAdditionalWork}
        onCancel={() => setAddWorkOpen(false)}
      >
        <Input
          label="Extra Labour (₹)"
          value={addLabourRs}
          onChangeText={setAddLabourRs}
          keyboardType="numeric"
        />
        <Input
          label="Extra Materials / Parts (₹)"
          value={addMaterialsRs}
          onChangeText={setAddMaterialsRs}
          keyboardType="numeric"
        />
        <Input
          label="Reason for Extra Work"
          value={addNotes}
          onChangeText={setAddNotes}
          placeholder="e.g. Copper valve replacement needed"
        />
      </ConfirmationSheet>

      {/* Payment Checkout Modal */}
      <Modal
        visible={payModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPayModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setPayModalOpen(false)} />
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom + 12, 24) }]}>
            <AppText variant="h2">Workdo Checkout (INR)</AppText>
            <AppText variant="display" color={Colors.primary}>
              {formatInrFromPaise(paymentOrderData?.order.amount_paise ?? booking.total_paise, true)}
            </AppText>

            {!paymentOrderData?.liveConfigured ? (
              <Card variant="muted" style={{ gap: 6 }}>
                <AppText variant="label" color={Colors.warning}>
                  SANDBOX PAYMENT MODE (LIVE KEYS UNCONFIGURED)
                </AppText>
                <AppText variant="caption" color={Colors.textSecondary}>
                  Live Razorpay merchant credentials are not configured on this server. You can test both success and failure verification boundaries honestly below.
                </AppText>
              </Card>
            ) : (
              <Card variant="muted" style={{ gap: 6 }}>
                <AppText variant="label" color={Colors.primary}>
                  RAZORPAY LIVE ORDER: {paymentOrderData.order.provider_order_id}
                </AppText>
                <Input
                  label="Razorpay Payment ID"
                  placeholder="pay_..."
                  value={livePaymentId}
                  onChangeText={setLivePaymentId}
                  autoCapitalize="none"
                />
                <Input
                  label="Razorpay Signature"
                  placeholder="HMAC-SHA256 signature"
                  value={liveSignature}
                  onChangeText={setLiveSignature}
                  autoCapitalize="none"
                />
              </Card>
            )}

            {paymentOutcomeMessage ? (
              <Card
                variant={paymentOutcomeMessage.tone === 'success' ? 'tinted' : 'default'}
                style={
                  paymentOutcomeMessage.tone === 'error'
                    ? { backgroundColor: Colors.errorSoft, borderColor: '#F5C6C1' }
                    : undefined
                }
              >
                <AppText
                  variant="bodyMedium"
                  color={
                    paymentOutcomeMessage.tone === 'success' ? Colors.primary : Colors.error
                  }
                >
                  {paymentOutcomeMessage.text}
                </AppText>
              </Card>
            ) : null}

            <AppText variant="label" color={Colors.textSecondary}>
              PAYMENT METHOD
            </AppText>
            <View style={styles.btnRow}>
              {(['upi', 'card', 'netbanking'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[styles.chip, payMethod === m && styles.chipActive]}
                >
                  <AppText variant="caption" color={payMethod === m ? '#FFFFFF' : Colors.text}>
                    {m.toUpperCase()}
                  </AppText>
                </Pressable>
              ))}
            </View>

            <ScrollView contentContainerStyle={{ gap: Spacing.sm }}>
              <Button
                title={
                  paymentOrderData?.liveConfigured
                    ? `Pay via ${payMethod.toUpperCase()}`
                    : 'Simulate Test Payment Success'
                }
                onPress={() => handleVerifyPayment('succeed')}
                loading={paying}
              />
              {!paymentOrderData?.liveConfigured ? (
                <Button
                  title="Simulate Payment Failure"
                  variant="danger"
                  onPress={() => handleVerifyPayment('fail')}
                  loading={paying}
                />
              ) : null}
              <Button
                title="Cancel"
                variant="secondary"
                onPress={() => setPayModalOpen(false)}
                disabled={paying}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  otpBox: {
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
  btnStack: { gap: Spacing.sm },
  starsRow: { flexDirection: 'row', gap: Spacing.sm },
  eventItem: {
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 2,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: { backgroundColor: Colors.primary },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: Colors.overlay,
  },
  modalSheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
});
