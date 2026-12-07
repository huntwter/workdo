import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDate } from '@/domain/i18n';
import {
  computeFeeBreakdown,
  computeQuoteTotalPaise,
  formatInrFromPaise,
  rupeesToPaise,
} from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import { subscribeToUserMarketplaceRealtime } from '@/services/chat';
import { getSignedBookingPhotoUrls } from '@/services/marketplace';
import {
  acceptFixedServiceRequest,
  fetchWorkerIncomingRequests,
  rejectServiceRequest,
  submitWorkerQuote,
} from '@/services/worker';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { ServiceRequestRow } from '@/types/database';

export default function WorkerRequestsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, userContext, isConfigured } = useAuth();
  const { triggerHaptic } = usePreferences();
  const { showToast } = useToast();

  const [actingId, setActingId] = useState<string | null>(null);
  const [photoUrlsByReq, setPhotoUrlsByReq] = useState<Record<string, string[]>>({});

  const [quoteTarget, setQuoteTarget] = useState<ServiceRequestRow | null>(null);
  const [visitFeeRs, setVisitFeeRs] = useState('149');
  const [labourRs, setLabourRs] = useState('450');
  const [materialsRs, setMaterialsRs] = useState('0');
  const [additionalRs, setAdditionalRs] = useState('0');
  const [proposedSlot, setProposedSlot] = useState('');
  const [notes, setNotes] = useState('');
  const [submittingQuote, setSubmittingQuote] = useState(false);

  const isApproved = userContext?.workerProfile?.verification_status === 'approved';
  const fetcher = useCallback(() => fetchWorkerIncomingRequests(), []);
  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const requests = data ?? [];

  const uid = session?.user?.id;
  useEffect(() => {
    if (!isConfigured || !uid) return;
    return subscribeToUserMarketplaceRealtime(uid, () => {
      reload(false);
    });
  }, [isConfigured, reload, uid]);

  const handleAcceptFixed = async (req: ServiceRequestRow) => {
    setActingId(req.id);
    try {
      const booking = await acceptFixedServiceRequest(req.id);
      triggerHaptic('success');
      showToast(`Accepted! Booking ${booking.booking_number} confirmed.`, 'success');
      await reload(false);
      router.push(`/booking/${booking.id}`);
    } catch (err) {
      triggerHaptic('error');
      showToast(err instanceof Error ? err.message : 'Request may have been claimed', 'error');
      await reload(false);
    } finally {
      setActingId(null);
    }
  };

  const handleReject = async (req: ServiceRequestRow) => {
    setActingId(req.id);
    try {
      await rejectServiceRequest(req.id);
      triggerHaptic('selection');
      showToast('Request dismissed', 'info');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to dismiss', 'error');
    } finally {
      setActingId(null);
    }
  };

  const handleSubmitQuote = async () => {
    if (!quoteTarget) return;
    setSubmittingQuote(true);
    try {
      await submitWorkerQuote({
        requestId: quoteTarget.id,
        labourPaise: rupeesToPaise(labourRs || '0'),
        visitFeePaise: rupeesToPaise(visitFeeRs || '0'),
        materialsPaise: rupeesToPaise(materialsRs || '0'),
        additionalPaise: rupeesToPaise(additionalRs || '0'),
        notes: notes.trim(),
        proposedSlot: proposedSlot.trim() || null,
      });
      triggerHaptic('success');
      showToast('Quotation sent to customer', 'success');
      setQuoteTarget(null);
      await reload(false);
    } catch (err) {
      triggerHaptic('error');
      showToast(err instanceof Error ? err.message : 'Failed to send quotation', 'error');
    } finally {
      setSubmittingQuote(false);
    }
  };

  let quotePreviewTotal = 0;
  let quotePreviewNet = 0;
  try {
    quotePreviewTotal = computeQuoteTotalPaise({
      visitFeePaise: rupeesToPaise(visitFeeRs || '0'),
      labourPaise: rupeesToPaise(labourRs || '0'),
      materialsPaise: rupeesToPaise(materialsRs || '0'),
      additionalPaise: rupeesToPaise(additionalRs || '0'),
    });
    quotePreviewNet = computeFeeBreakdown({
      subtotalPaise: quotePreviewTotal,
      commissionBps: 800,
    }).workerNetPaise;
  } catch {
    quotePreviewTotal = 0;
  }

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : requests}
        keyExtractor={(req) => req.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <AppText variant="h1">Incoming Requests</AppText>
            {!isApproved ? (
              <Card variant="muted">
                <AppText variant="bodyMedium" color={Colors.warning}>
                  Your profile is currently {userContext?.workerProfile?.verification_status ?? 'pending'}.
                  You will receive matched customer requests once an admin approves your account.
                </AppText>
              </Card>
            ) : null}
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        renderItem={({ item: req }) => (
          <Card style={styles.card}>
            <View style={styles.header}>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="h3">{req.category?.name ?? 'Service Request'}</AppText>
                <AppText variant="caption" color={Colors.textSecondary}>
                  {req.public_area_label} • {formatIstDate(req.preferred_date)} ({req.preferred_slot})
                </AppText>
              </View>
              <StatusBadge
                label={req.pricing_type === 'fixed' ? 'Fixed Price' : 'Quote Needed'}
                tone={req.pricing_type === 'fixed' ? 'success' : 'warning'}
              />
            </View>

            <AppText variant="body">{req.problem_description}</AppText>

            {req.photo_urls && req.photo_urls.length > 0 ? (
              photoUrlsByReq[req.id] ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
                  {photoUrlsByReq[req.id].map((uri) => (
                    <Image
                      key={uri}
                      source={{ uri }}
                      style={{ width: 76, height: 76, borderRadius: Radius.md, backgroundColor: Colors.surfaceMuted }}
                    />
                  ))}
                </ScrollView>
              ) : (
                <Button
                  title={`View ${req.photo_urls.length} Problem Photo(s)`}
                  variant="ghost"
                  compact
                  onPress={async () => {
                    const signed = await getSignedBookingPhotoUrls(req.photo_urls);
                    setPhotoUrlsByReq((prev) => ({ ...prev, [req.id]: signed }));
                  }}
                />
              )
            ) : null}

            {req.pricing_type === 'fixed' && req.quoted_fixed_paise ? (
              <AppText variant="h3" color={Colors.primary}>
                Fixed Payout Base: {formatInrFromPaise(req.quoted_fixed_paise)}
              </AppText>
            ) : null}

            <AppText variant="caption" color={Colors.textMuted}>
              Full customer street address unlocks after booking confirmation.
            </AppText>

            <View style={styles.actions}>
              <Button
                title="Reject"
                variant="secondary"
                compact
                loading={actingId === req.id}
                disabled={actingId === req.id}
                onPress={() => handleReject(req)}
                style={{ flex: 1 }}
              />
              {req.pricing_type === 'fixed' && req.quoted_fixed_paise ? (
                <Button
                  title="Accept Job"
                  compact
                  haptic="success"
                  loading={actingId === req.id}
                  disabled={actingId === req.id}
                  onPress={() => handleAcceptFixed(req)}
                  style={{ flex: 2 }}
                />
              ) : (
                <Button
                  title="Send Quotation"
                  compact
                  disabled={actingId === req.id}
                  onPress={() => {
                    setQuoteTarget(req);
                    setProposedSlot(req.preferred_slot);
                  }}
                  style={{ flex: 2 }}
                />
              )}
            </View>
          </Card>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.stack}>
              <LoadingCardSkeleton />
              <LoadingCardSkeleton />
            </View>
          ) : (
            <EmptyState
              icon="flash-outline"
              title="No incoming requests"
              description="Requests matching your approved categories and service area will appear here."
            />
          )
        }
      />

      {/* Quotation Builder Modal with Live Total Preview */}
      <Modal
        visible={Boolean(quoteTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setQuoteTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setQuoteTarget(null)} />
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom + 12, 24) }]}>
            <AppText variant="h2">Submit Itemized Quotation</AppText>
            <ScrollView contentContainerStyle={styles.modalForm} keyboardShouldPersistTaps="handled">
              <Input
                label="Visit / Inspection Fee (₹)"
                value={visitFeeRs}
                onChangeText={setVisitFeeRs}
                keyboardType="numeric"
              />
              <Input
                label="Labour Charges (₹)"
                value={labourRs}
                onChangeText={setLabourRs}
                keyboardType="numeric"
              />
              <Input
                label="Materials Estimate (₹)"
                value={materialsRs}
                onChangeText={setMaterialsRs}
                keyboardType="numeric"
              />
              <Input
                label="Additional Charges (₹)"
                value={additionalRs}
                onChangeText={setAdditionalRs}
                keyboardType="numeric"
              />
              <Card variant="tinted" style={{ gap: 4 }}>
                <AppText variant="label" color={Colors.primary}>
                  QUOTE SUMMARY PREVIEW
                </AppText>
                <AppText variant="h3">
                  Customer Total: {formatInrFromPaise(quotePreviewTotal)}
                </AppText>
                <AppText variant="caption" color={Colors.textSecondary}>
                  Estimated Net (at 8% default fee): {formatInrFromPaise(quotePreviewNet)}
                </AppText>
              </Card>
              <Input
                label="Suggest Alternate Time Slot (Optional)"
                value={proposedSlot}
                onChangeText={setProposedSlot}
                placeholder="e.g. 10:00 AM - 12:00 PM"
              />
              <Input
                label="Notes for Customer"
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder="Explain included work, warranty, or parts needed..."
              />
              <View style={styles.actions}>
                <Button
                  title="Cancel"
                  variant="secondary"
                  onPress={() => setQuoteTarget(null)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Submit Quote"
                  onPress={handleSubmitQuote}
                  loading={submittingQuote}
                  haptic="success"
                  style={{ flex: 2 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenBody: { padding: 0 },
  listContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  headerBlock: { gap: Spacing.md },
  stack: { gap: Spacing.md },
  card: { gap: Spacing.md },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  actions: { flexDirection: 'row', gap: Spacing.sm },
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
    maxHeight: '88%',
    gap: Spacing.md,
  },
  modalForm: { gap: Spacing.md, paddingBottom: Spacing.xl },
});
