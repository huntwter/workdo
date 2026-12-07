import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminGetWorkerDocumentSignedUrl,
  adminReviewWorker,
  fetchAdminWorkers,
} from '@/services/admin';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { VerificationStatus, WorkerDocumentRow, WorkerProfileRow } from '@/types/database';

export default function AdminWorkersScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [workers, setWorkers] = useState<(WorkerProfileRow & { documents?: WorkerDocumentRow[] })[]>(
    []
  );
  const [filter, setFilter] = useState<'all' | VerificationStatus>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [reviewAction, setReviewAction] = useState<{
    worker: WorkerProfileRow;
    status: Exclude<VerificationStatus, 'pending'>;
  } | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    try {
      const list = await fetchAdminWorkers();
      setWorkers(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load workers', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isConfigured, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = workers.filter((w) =>
    filter === 'all' ? true : w.verification_status === filter
  );

  const handleOpenDocument = async (storagePath: string) => {
    try {
      const signedUrl = await adminGetWorkerDocumentSignedUrl(storagePath);
      await WebBrowser.openBrowserAsync(signedUrl);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open document', 'error');
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewAction) return;
    setSubmitting(true);
    try {
      await adminReviewWorker(reviewAction.worker.user_id, reviewAction.status, notes.trim());
      setReviewAction(null);
      setNotes('');
      showToast(`Worker marked ${reviewAction.status}`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review failed', 'error');
    } finally {
      setSubmitting(false);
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
      <AppText variant="h1">Worker Verification & Directory</AppText>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {(['pending', 'under_review', 'approved', 'rejected', 'suspended', 'all'] as const).map(
          (st) => (
            <Pressable
              key={st}
              onPress={() => setFilter(st)}
              style={[styles.pill, filter === st && styles.pillActive]}
            >
              <AppText variant="caption" color={filter === st ? '#FFFFFF' : Colors.textSecondary}>
                {st.replace('_', ' ').toUpperCase()}
              </AppText>
            </Pressable>
          )
        )}
      </ScrollView>

      {loading ? (
        <LoadingCardSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title={`No ${filter} workers`}
          description="Worker verification applications will show up here for review."
        />
      ) : (
        <View style={styles.stack}>
          {filtered.map((w) => (
            <Card key={w.user_id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <AppText variant="h3">{w.display_name}</AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    {w.experience_years} yrs • {w.working_locality}, {w.working_city} (
                    {w.working_pin_code ?? 'No PIN'})
                  </AppText>
                </View>
                <StatusBadge
                  label={w.verification_status.toUpperCase()}
                  tone={
                    w.verification_status === 'approved'
                      ? 'success'
                      : w.verification_status === 'rejected' || w.verification_status === 'suspended'
                      ? 'error'
                      : 'warning'
                  }
                />
              </View>

              <AppText variant="caption" color={Colors.textSecondary}>
                Skills: {w.skills.join(', ') || 'None specified'}
              </AppText>

              {(w.documents ?? []).length > 0 ? (
                <View style={styles.docsRow}>
                  {(w.documents ?? []).map((doc) => (
                    <Button
                      key={doc.id}
                      title={`Inspect ${doc.doc_type.replace('_', ' ')}`}
                      variant="outline"
                      compact
                      onPress={() => handleOpenDocument(doc.storage_path)}
                    />
                  ))}
                </View>
              ) : (
                <AppText variant="caption" color={Colors.textMuted}>
                  No private KYC documents uploaded yet.
                </AppText>
              )}

              <View style={styles.actions}>
                {w.verification_status !== 'approved' ? (
                  <Button
                    title="Approve"
                    compact
                    onPress={() => setReviewAction({ worker: w, status: 'approved' })}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {w.verification_status !== 'rejected' && w.verification_status !== 'approved' ? (
                  <Button
                    title="Reject"
                    variant="secondary"
                    compact
                    onPress={() => setReviewAction({ worker: w, status: 'rejected' })}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {w.verification_status !== 'suspended' ? (
                  <Button
                    title="Suspend"
                    variant="danger"
                    compact
                    onPress={() => setReviewAction({ worker: w, status: 'suspended' })}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </Card>
          ))}
        </View>
      )}

      <ConfirmationSheet
        visible={Boolean(reviewAction)}
        title={`Confirm Worker ${reviewAction?.status.toUpperCase() ?? ''}`}
        message={`Update verification status for ${reviewAction?.worker.display_name ?? ''}? This action is logged permanently.`}
        confirmLabel="Confirm & Log"
        destructive={reviewAction?.status === 'rejected' || reviewAction?.status === 'suspended'}
        loading={submitting}
        onConfirm={handleConfirmReview}
        onCancel={() => setReviewAction(null)}
      >
        <Input
          label="Reviewer Notes"
          placeholder="Document check details or reason..."
          value={notes}
          onChangeText={setNotes}
        />
      </ConfirmationSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { gap: Spacing.sm },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  stack: { gap: Spacing.md },
  card: { gap: Spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  docsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
});
