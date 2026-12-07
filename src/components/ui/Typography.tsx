import React from 'react';
import { Text, type TextProps } from 'react-native';
import { Colors, Typography } from '@/theme/tokens';

type Variant = keyof typeof Typography;

interface AppTextProps extends TextProps {
  variant?: Variant;
  color?: string;
}

export function AppText({
  variant = 'body',
  color = Colors.text,
  style,
  children,
  ...rest
}: AppTextProps) {
  return (
    <Text style={[Typography[variant], { color }, style]} {...rest}>
      {children}
    </Text>
  );
}

