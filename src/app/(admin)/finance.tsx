import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { Input } from '@/components/ui/Input';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDateTime } from '@/domain/i18n';
import { bpsToPercentLabel, formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminReconcilePayments,
  adminSettleWorkerPayout,
  adminUpdateFeeConfig,
  fetchAdminFinanceData,
  type ReconciliationReport,
} from '@/services/admin';
import { Colors, Spacing } from '@/theme/tokens';
import type { WorkerSettlementRow } from '@/types/database';

export default function AdminFinanceScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [commissionPctInput, setCommissionPctInput] = useState('8');
  const [settlingTarget, setSettlingTarget] = useState<WorkerSettlementRow | null>(null);
  const [payoutRef, setPayoutRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmFeeOpen, setConfirmFeeOpen] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reconciliation, setReconciliation] = useState<ReconciliationReport | null>(null);

  const fetcher = useCallback(() => fetchAdminFinanceData(), []);
  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);

  const transactions = data?.transactions ?? [];
  const settlements = data?.settlements ?? [];
  const feeConfigs = data?.feeConfigs ?? [];
  const activeGlobal = feeConfigs.find((f) => f.is_active && !f.category_id);

  useEffect(() => {
    if (!activeGlobal) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) setCommissionPctInput(String(activeGlobal.commission_bps / 100));
    });
    return () => {
      active = false;
    };
  }, [activeGlobal]);

  const handleSaveCommission = async () => {
    const pct = Number(commissionPctInput);
    if (!Number.isFinite(pct) || pct < 0 || pct > 40) {
      showToast('Enter a valid commission percentage between 0 and 40', 'error');
      return;
    }
    setSaving(true);
    try {
      await adminUpdateFeeConfig({
        categoryId: null,
        commissionBps: Math.round(pct * 100),
      });
      setConfirmFeeOpen(false);
      showToast(`Global Workdo commission updated to ${pct}%`, 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update commission', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSettle = async () => {
    if (!settlingTarget || !payoutRef.trim()) {
      showToast('Enter bank/UTR payout reference', 'error');
      return;
    }
    setSaving(true);
    try {
      await adminSettleWorkerPayout(settlingTarget.id, payoutRef.trim());
      setSettlingTarget(null);
      setPayoutRef('');
      showToast('Worker settlement marked settled', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Settlement failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunReconciliation = async () => {
    setReconciling(true);
    try {
      const report = await adminReconcilePayments();
      setReconciliation(report);
      showToast(
        report.healthy ? 'Ledger reconciliation passed!' : 'Discrepancies found in ledger',
        report.healthy ? 'success' : 'warning'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reconciliation failed', 'error');
    } finally {
      setReconciling(false);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <AppText variant="h1">Finance & Commissions</AppText>

      {/* Commission Configuration */}
      <Card style={styles.card}>
        <AppText variant="h3">Platform Commission Settings</AppText>
        <AppText variant="caption" color={Colors.textSecondary}>
          Current Global Rate:{' '}
          {activeGlobal ? bpsToPercentLabel(activeGlobal.commission_bps) : '8%'}
        </AppText>
        <Input
          label="Global Workdo Commission (%)"
          value={commissionPctInput}
          onChangeText={setCommissionPctInput}
          keyboardType="decimal-pad"
        />
        <Button
          title="Update Commission Rate"
          compact
          onPress={() => setConfirmFeeOpen(true)}
        />
      </Card>

      {/* Ledger Reconciliation */}
      <Card style={styles.card}>
        <View style={styles.rowBetween}>
          <AppText variant="h3">Payment & Settlement Reconciliation</AppText>
          <Button
            title="Run Check"
            variant="outline"
            compact
            loading={reconciling}
            onPress={handleRunReconciliation}
          />
        </View>
        {reconciliation ? (
          <View style={{ gap: 4 }}>
            <StatusBadge
              label={reconciliation.healthy ? 'LEDGER HEALTHY' : 'MISMATCH DETECTED'}
              tone={reconciliation.healthy ? 'success' : 'error'}
            />
            <AppText variant="caption" color={Colors.textSecondary}>
              Paid bookings: {reconciliation.paidBookingsCount} • Captured TX:{' '}
              {reconciliation.capturedTransactionsCount} • Settlements:{' '}
              {reconciliation.settlementsCount}
            </AppText>
          </View>
        ) : (
          <AppText variant="caption" color={Colors.textMuted}>
            Cross-check paid bookings against verified transactions and worker settlements.
          </AppText>
        )}
      </Card>

      {/* Worker Settlements Queue */}
      <AppText variant="h2">Worker Settlements ({settlements.length})</AppText>
      {loading ? (
        <LoadingCardSkeleton />
      ) : (
        <View style={styles.stack}>
          {settlements.map((s) => (
            <Card key={s.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View>
                  <AppText variant="h3">
                    {s.booking?.booking_number ?? s.id.slice(0, 8)}
                  </AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    Gross {formatInrFromPaise(s.gross_paise)} • Fee{' '}
                    {formatInrFromPaise(s.commission_paise)}
                  </AppText>
                </View>
                <StatusBadge
                  label={s.status.toUpperCase()}
                  tone={s.status === 'settled' ? 'success' : 'warning'}
                />
              </View>
              <View style={styles.rowBetween}>
                <AppText variant="h3" color={Colors.primary}>
                  Net: {formatInrFromPaise(s.net_payable_paise, true)}
                </AppText>
                {s.status === 'pending' || s.status === 'processing' ? (
                  <Button title="Mark Settled" compact onPress={() => setSettlingTarget(s)} />
                ) : (
                  <AppText variant="caption" color={Colors.textMuted}>
                    Ref: {s.payout_reference ?? 'N/A'}
                  </AppText>
                )}
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Payment Transactions */}
      <AppText variant="h2">Payment Transactions ({transactions.length})</AppText>
      <View style={styles.stack}>
        {transactions.map((tx) => (
          <Card key={tx.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <AppText variant="bodyMedium">
                {formatInrFromPaise(tx.amount_paise, true)} • {tx.method.toUpperCase()}
              </AppText>
              <StatusBadge
                label={`${tx.mode.toUpperCase()} • ${tx.status.toUpperCase()}`}
                tone={tx.status === 'captured' ? 'success' : 'error'}
              />
            </View>
            <AppText variant="caption" color={Colors.textMuted}>
              {tx.provider_payment_id ?? tx.id} • {formatIstDateTime(tx.created_at)}
            </AppText>
          </Card>
        ))}
      </View>

      <ConfirmationSheet
        visible={confirmFeeOpen}
        title="Update Platform Commission?"
        message={`Set Workdo global commission to ${commissionPctInput}% for all new bookings?`}
        confirmLabel="Update Rate"
        loading={saving}
        onConfirm={handleSaveCommission}
        onCancel={() => setConfirmFeeOpen(false)}
      />

      <ConfirmationSheet
        visible={Boolean(settlingTarget)}
        title="Confirm Worker Payout"
        message={`Mark ${formatInrFromPaise(
          settlingTarget?.net_payable_paise ?? 0,
          true
        )} as settled?`}
        confirmLabel="Confirm Payout"
        loading={saving}
        onConfirm={handleConfirmSettle}
        onCancel={() => setSettlingTarget(null)}
      >
        <Input
          label="Bank / IMPS / UPI Reference (UTR)"
          placeholder="e.g. UTR314159265"
          value={payoutRef}
          onChangeText={setPayoutRef}
        />
      </ConfirmationSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm },
  stack: { gap: Spacing.md },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
