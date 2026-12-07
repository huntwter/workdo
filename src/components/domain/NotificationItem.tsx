import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatIstDateTime } from '@/domain/i18n';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { NotificationRow } from '@/types/database';
import { AppText } from '../ui/Typography';

export function NotificationItem({
  item,
  onPress,
}: {
  item: NotificationRow;
  onPress: () => void;
}) {
  const isUnread = !item.read_at;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        isUnread && styles.unreadRow,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.iconBox}>
        <Ionicons
          name={item.type.includes('payment') ? 'card-outline' : 'notifications-outline'}
          size={20}
          color={Colors.primary}
        />
      </View>
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <AppText variant="bodyMedium" style={styles.title}>
            {item.title}
          </AppText>
          {isUnread ? <View style={styles.unreadDot} /> : null}
        </View>
        <AppText variant="caption" color={Colors.textSecondary}>
          {item.body}
        </AppText>
        <AppText variant="caption" color={Colors.textMuted}>
          {formatIstDateTime(item.created_at)}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  unreadRow: {
    borderColor: Colors.primaryBorder,
    backgroundColor: Colors.primarySoft,
  },
  pressed: {
    opacity: 0.9,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  title: {
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
});

