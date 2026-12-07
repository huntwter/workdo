import React from 'react';
import { StyleSheet, TextInput, type TextInputProps, View, type ViewStyle } from 'react-native';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import { AppText } from './Typography';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  prefix?: string;
  containerStyle?: ViewStyle;
}

export function Input({
  label,
  error,
  helperText,
  prefix,
  containerStyle,
  style,
  ...rest
}: InputProps) {
  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <AppText variant="label" color={Colors.textSecondary} style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <View style={[styles.inputWrap, error ? styles.inputError : null]}>
        {prefix ? (
          <AppText variant="bodyMedium" color={Colors.textSecondary} style={styles.prefix}>
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          placeholderTextColor={Colors.textMuted}
          style={[styles.input, rest.multiline && styles.multiline, style]}
          {...rest}
        />
      </View>
      {error ? (
        <AppText variant="caption" color={Colors.error}>
          {error}
        </AppText>
      ) : helperText ? (
        <AppText variant="caption" color={Colors.textMuted}>
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  label: {
    marginLeft: 2,
  },
  inputWrap: {
    minHeight: 48,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  inputError: {
    borderColor: Colors.error,
  },
  prefix: {
    paddingRight: Spacing.xs,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    paddingVertical: 10,
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
});

