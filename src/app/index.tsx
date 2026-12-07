import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Colors } from '@/theme/tokens';

export default function IndexGate() {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: Colors.background,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <ActivityIndicator size="large" color={Colors.primary} />
    </View>
  );
}
