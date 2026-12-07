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
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminSettleWorkerPayout,
  adminUpdateFeeConfig,
  fetchAdminFinanceData,
} from '@/services/admin';
import { Colors, Spacing } from '@/theme/tokens';
import type {
  PaymentTransactionRow,
  PlatformFeeConfigRow,
  WorkerSettlementRow,
} from '@/types/database';

export default function AdminFinanceScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [transactions, setTransactions] = useState<PaymentTransactionRow[]>([]);
  const [settlements, setSettlements] = useState<WorkerSettlementRow[]>([]);
  const [feeConfigs, setFeeConfigs] = useState<PlatformFeeConfigRow[]>([]);
  const [commissionPctInput, setCommissionPctInput] = useState('8');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [settlingTarget, setSettlingTarget] = useState<WorkerSettlementRow | null>(null);
  const [payoutRef, setPayoutRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmFeeOpen, setConfirmFeeOpen] = useState(false);

  const load = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetchAdminFinanceData();
      setTransactions(res.transactions);
      setSettlements(res.settlements);
      setFeeConfigs(res.feeConfigs);
      const activeGlobal = res.feeConfigs.find((f) => f.is_active && !f.category_id);
      if (activeGlobal) {
        setCommissionPctInput(String(activeGlobal.commission_bps / 100));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load finance data', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isConfigured, showToast]);

  useEffect(() => {
    load();
  }, [load]);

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
      await load();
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
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Settlement failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeGlobal = feeConfigs.find((f) => f.is_active && !f.category_id);

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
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
                  <Button
                    title="Mark Settled"
                    compact
                    onPress={() => setSettlingTarget(s)}
                  />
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
