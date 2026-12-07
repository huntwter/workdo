import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { updateUserProfile } from '@/services/auth';
import { Colors, Radius, Spacing } from '@/theme/tokens';

export default function ProfileSetupScreen() {
  const { userContext, refreshUserContext } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [fullName, setFullName] = useState(
    userContext?.profile.full_name === 'Workdo User' ? '' : userContext?.profile.full_name ?? ''
  );
  const [email, setEmail] = useState(userContext?.profile.email ?? '');
  const [language, setLanguage] = useState<'en' | 'hi'>(
    userContext?.profile.preferred_language ?? 'en'
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (fullName.trim().length < 2) {
      showToast('Please enter your full name', 'error');
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile({
        full_name: fullName.trim(),
        email: email.trim() || null,
        preferred_language: language,
      });
      await refreshUserContext();
      showToast('Profile saved!', 'success');
      router.replace('/(customer)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen keyboardAware>
      <View style={styles.header}>
        <AppText variant="h1">Complete your profile</AppText>
        <AppText variant="body" color={Colors.textSecondary}>
          This helps local professionals address you properly and send invoices.
        </AppText>
      </View>

      <Card style={styles.card}>
        <Input
          label="Full Name"
          placeholder="e.g. Aarav Sharma"
          value={fullName}
          onChangeText={setFullName}
        />
        <Input
          label="Email (Optional)"
          placeholder="For invoices and receipts"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <View style={styles.langBlock}>
          <AppText variant="label" color={Colors.textSecondary}>
            PREFERRED LANGUAGE
          </AppText>
          <View style={styles.langRow}>
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'hi', label: 'हिन्दी (Hindi)' },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.code}
                onPress={() => setLanguage(opt.code)}
                style={[styles.langBtn, language === opt.code && styles.langBtnActive]}
              >
                <AppText
                  variant="bodyMedium"
                  color={language === opt.code ? '#FFFFFF' : Colors.text}
                >
                  {opt.label}
                </AppText>
              </Pressable>
            ))}
          </View>
        </View>

        <Button title="Continue to Workdo" onPress={handleSave} loading={saving} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.xs,
    marginTop: Spacing.lg,
  },
  card: {
    gap: Spacing.lg,
  },
  langBlock: {
    gap: Spacing.sm,
  },
  langRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  langBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBtnActive: {
    backgroundColor: Colors.primary,
  },
});

