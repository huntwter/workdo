import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getModalFadeIn } from '@/theme/motion';
import { Colors, Elevation, Radius, Spacing } from '@/theme/tokens';
import { Button } from './Button';
import { AppText } from './Typography';

interface ConfirmationSheetProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationSheet({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmationSheetProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <Animated.View
        entering={getModalFadeIn(Boolean(reducedMotion))}
        style={styles.backdrop}
      >
        <Pressable style={styles.scrim} onPress={onCancel} />
        <Animated.View
          entering={
            reducedMotion
              ? undefined
              : SlideInDown.springify().damping(24).stiffness(260).mass(0.8)
          }
          style={[
            styles.sheet,
            Elevation.floating,
            { paddingBottom: Math.max(insets.bottom + 14, 26) },
          ]}
        >
          <View style={styles.handle} />
          <AppText variant="h2">{title}</AppText>
          <AppText variant="body" color={Colors.textSecondary}>
            {message}
          </AppText>
          {children}
          <View style={styles.actions}>
            <Button
              title={cancelLabel}
              variant="secondary"
              onPress={onCancel}
              style={styles.actionBtn}
              disabled={loading}
            />
            <Button
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              loading={loading}
              haptic={destructive ? 'warning' : 'selection'}
              style={styles.actionBtn}
            />
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: Colors.overlay,
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.borderStrong,
    alignSelf: 'center',
    marginBottom: Spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
  actionBtn: {
    flex: 1,
  },
});
