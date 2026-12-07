import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  BOOKING_STATUS_META,
  isActiveBookingStatus,
  PAYMENT_STATUS_META,
} from '@/domain/bookingStateMachine';
import { formatIstDate } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { Colors, Spacing } from '@/theme/tokens';
import type { BookingRow } from '@/types/database';
import { Card } from '../ui/Card';
import { StatusBadge } from '../ui/StatusBadge';
import { AppText } from '../ui/Typography';

interface BookingCardProps {
  booking: BookingRow;
  perspective: 'customer' | 'worker' | 'admin';
  onPress: () => void;
}

export const BookingCard = React.memo(function BookingCard({
  booking,
  perspective,
  onPress,
}: BookingCardProps) {
  const statusMeta = BOOKING_STATUS_META[booking.status];
  const payMeta = PAYMENT_STATUS_META[booking.payment_status];
  const isLive = isActiveBookingStatus(booking.status);

  const counterpartyName =
    perspective === 'worker'
      ? booking.customer?.full_name || 'Customer'
      : booking.worker?.display_name || 'Assigned Professional';

  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <AppText variant="label" color={Colors.textMuted}>
            {booking.booking_number}
          </AppText>
          <AppText variant="h3">{booking.category?.name ?? 'Home Service'}</AppText>
        </View>
        <StatusBadge label={statusMeta.label} tone={statusMeta.tone} liveDot={isLive} />
      </View>

      <View style={styles.detailRow}>
        <Ionicons name="person-outline" size={15} color={Colors.textSecondary} />
        <AppText variant="caption" color={Colors.textSecondary}>
          {counterpartyName}
        </AppText>
      </View>

      <View style={styles.detailRow}>
        <Ionicons name="calendar-outline" size={15} color={Colors.textSecondary} />
        <AppText variant="caption" color={Colors.textSecondary}>
          {formatIstDate(booking.scheduled_date)} • {booking.scheduled_slot}
        </AppText>
      </View>

      <View style={styles.detailRow}>
        <Ionicons name="location-outline" size={15} color={Colors.textSecondary} />
        <AppText variant="caption" color={Colors.textSecondary} numberOfLines={1}>
          {booking.public_area_label}
        </AppText>
      </View>

      <View style={styles.footer}>
        <StatusBadge label={payMeta.label} tone={payMeta.tone} />
        <AppText variant="h3" color={Colors.primary}>
          {booking.total_paise > 0
            ? formatInrFromPaise(
                perspective === 'worker' ? booking.worker_net_paise : booking.total_paise
              )
            : 'Quote Pending'}
        </AppText>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    gap: Spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  headerLeft: {
    flex: 1,
    gap: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
