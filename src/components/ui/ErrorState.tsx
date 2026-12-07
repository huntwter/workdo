import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import { Button } from './Button';
import { AppText } from './Typography';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: ErrorStateProps) {
  return (
    <View style={styles.container}>
      <Ionicons name="alert-circle-outline" size={32} color={Colors.error} />
      <AppText variant="h3" style={styles.center}>
        {title}
      </AppText>
      <AppText variant="caption" color={Colors.textSecondary} style={styles.center}>
        {message}
      </AppText>
      {onRetry ? (
        <Button title="Retry" variant="outline" onPress={onRetry} compact />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.errorSoft,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: '#F5C6C1',
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  center: {
    textAlign: 'center',
  },
});

