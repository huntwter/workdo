import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Colors, Radius, Spacing } from '@/theme/tokens';

interface SearchBarProps {
  value: string;
  onChangeText: (val: string) => void;
  placeholder?: string;
  onSubmit?: () => void;
  onPressFilter?: () => void;
  activeFiltersCount?: number;
}

export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Search services or professionals...',
  onSubmit,
  onPressFilter,
  activeFiltersCount = 0,
}: SearchBarProps) {
  return (
    <View style={styles.row}>
      <View style={styles.box}>
        <Ionicons name="search-outline" size={20} color={Colors.textSecondary} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.textMuted}
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          style={styles.input}
        />
        {value.length > 0 ? (
          <Pressable onPress={() => onChangeText('')} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {onPressFilter ? (
        <Pressable
          onPress={onPressFilter}
          style={({ pressed }) => [
            styles.filterBtn,
            activeFiltersCount > 0 && styles.filterActive,
            pressed && styles.pressed,
          ]}
          accessibilityLabel="Filter services"
        >
          <Ionicons
            name="options-outline"
            size={20}
            color={activeFiltersCount > 0 ? '#FFFFFF' : Colors.text}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  box: {
    flex: 1,
    minHeight: 48,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    paddingVertical: 10,
  },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  pressed: {
    opacity: 0.85,
  },
});

