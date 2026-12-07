import React from 'react';
import { StyleSheet, View } from 'react-native';
import { bpsToPercentLabel, formatInrFromPaise } from '@/domain/pricing';
import { Colors, Spacing } from '@/theme/tokens';
import { Card } from '../ui/Card';
import { AppText } from '../ui/Typography';

interface PriceBreakdownProps {
  labourPaise: number;
  visitFeePaise: number;
  materialsPaise: number;
  additionalPaise: number;
  totalPaise: number;
  commissionRateBps?: number;
  commissionPaise?: number;
  paymentFeePaise?: number;
  taxPaise?: number;
  workerNetPaise?: number;
  showWorkerDeductions?: boolean;
  title?: string;
}

function Row({
  label,
  value,
  highlight = false,
  muted = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  muted?: boolean;
}) {
  return (
    <View style={styles.row}>
      <AppText
        variant={highlight ? 'h3' : 'body'}
        color={muted ? Colors.textSecondary : Colors.text}
      >
        {label}
      </AppText>
      <AppText
        variant={highlight ? 'h3' : 'bodyMedium'}
        color={highlight ? Colors.primary : muted ? Colors.textSecondary : Colors.text}
      >
        {value}
      </AppText>
    </View>
  );
}

export function PriceBreakdown({
  labourPaise,
  visitFeePaise,
  materialsPaise,
  additionalPaise,
  totalPaise,
  commissionRateBps = 800,
  commissionPaise = 0,
  paymentFeePaise = 0,
  taxPaise = 0,
  workerNetPaise = 0,
  showWorkerDeductions = false,
  title = 'Price Breakdown',
}: PriceBreakdownProps) {
  return (
    <Card style={styles.card}>
      <AppText variant="h3">{title}</AppText>

      <View style={styles.rows}>
        {visitFeePaise > 0 ? (
          <Row label="Inspection / Visit Fee" value={formatInrFromPaise(visitFeePaise)} />
        ) : null}
        {labourPaise > 0 ? (
          <Row label="Labour & Service Charges" value={formatInrFromPaise(labourPaise)} />
        ) : null}
        {materialsPaise > 0 ? (
          <Row label="Materials & Parts" value={formatInrFromPaise(materialsPaise)} />
        ) : null}
        {additionalPaise > 0 ? (
          <Row label="Approved Additional Work" value={formatInrFromPaise(additionalPaise)} />
        ) : null}
      </View>

      <View style={styles.divider} />
      <Row label="Total Payable" value={formatInrFromPaise(totalPaise)} highlight />

      {showWorkerDeductions ? (
        <>
          <View style={styles.divider} />
          <Row
            label={`Workdo Commission (${bpsToPercentLabel(commissionRateBps)})`}
            value={`-${formatInrFromPaise(commissionPaise)}`}
            muted
          />
          {paymentFeePaise > 0 ? (
            <Row
              label="Payment Gateway Charges"
              value={`-${formatInrFromPaise(paymentFeePaise)}`}
              muted
            />
          ) : null}
          {taxPaise > 0 ? (
            <Row label="Applicable Taxes" value={`-${formatInrFromPaise(taxPaise)}`} muted />
          ) : null}
          <Row label="Worker Net Payable" value={formatInrFromPaise(workerNetPaise)} highlight />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  rows: {
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
  },
});

