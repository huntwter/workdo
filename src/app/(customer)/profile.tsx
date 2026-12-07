import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import { requestAccountDeletion, updateUserProfile } from '@/services/auth';
import { Colors, Radius, Spacing } from '@/theme/tokens';

function MenuItem({
  icon,
  label,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.78 }]}
    >
      <View style={styles.menuIcon}>
        <Ionicons name={icon} size={20} color={Colors.primary} />
      </View>
      <View style={styles.menuBody}>
        <AppText variant="bodyMedium">{label}</AppText>
        {subtitle ? (
          <AppText variant="caption" color={Colors.textSecondary}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
    </Pressable>
  );
}

export default function CustomerProfileScreen() {
  const router = useRouter();
  const { userContext, isWorker, isAdmin, switchAppMode, refreshUserContext, signOut } =
    useAuth();
  const { hapticsEnabled, setHapticsEnabled, triggerHaptic } = usePreferences();
  const { showToast } = useToast();

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(userContext?.profile.full_name ?? '');
  const [email, setEmail] = useState(userContext?.profile.email ?? '');
  const [language, setLanguage] = useState<'en' | 'hi'>(
    userContext?.profile.preferred_language ?? 'en'
  );
  const [saving, setSaving] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleSaveProfile = async () => {
    if (fullName.trim().length < 2) {
      showToast('Enter a valid name', 'error');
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
      setEditing(false);
      triggerHaptic('success');
      showToast('Profile updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchToWorker = async () => {
    try {
      await switchAppMode('worker');
      triggerHaptic('selection');
      router.replace('/(worker)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to switch mode', 'error');
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await requestAccountDeletion(deleteReason || 'Requested via Customer Profile');
      setDeleteOpen(false);
      showToast('Account deletion request recorded', 'info');
      await refreshUserContext();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit request', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Screen keyboardAware>
      <AppText variant="h1">Profile & Account</AppText>

      <Card style={styles.profileCard}>
        <View style={styles.profileHeader}>
          <View style={styles.avatarCircle}>
            <AppText variant="h2" color={Colors.primary}>
              {(userContext?.profile.full_name?.[0] ?? 'W').toUpperCase()}
            </AppText>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="h2">{userContext?.profile.full_name ?? 'Workdo User'}</AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              {userContext?.user.phone ?? userContext?.profile.email ?? 'Signed in'}
            </AppText>
            <View style={styles.roleRow}>
              <StatusBadge label="Customer" tone="success" />
              {isWorker ? <StatusBadge label="Worker Enabled" tone="info" /> : null}
              {isAdmin ? <StatusBadge label="Admin" tone="warning" /> : null}
            </View>
          </View>
          <Button
            title={editing ? 'Close' : 'Edit'}
            variant="outline"
            compact
            onPress={() => {
              setFullName(userContext?.profile.full_name ?? '');
              setEmail(userContext?.profile.email ?? '');
              setLanguage(userContext?.profile.preferred_language ?? 'en');
              setEditing((v) => !v);
            }}
          />
        </View>

        {editing ? (
          <View style={styles.editForm}>
            <Input label="Full Name" value={fullName} onChangeText={setFullName} />
            <Input
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <AppText variant="label" color={Colors.textSecondary}>
              LANGUAGE PREFERENCE
            </AppText>
            <View style={styles.langRow}>
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'hi', label: 'हिन्दी' },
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
            <Button title="Save Changes" onPress={handleSaveProfile} loading={saving} />
          </View>
        ) : null}
      </Card>

      {/* Role Switcher */}
      <Card variant="tinted" style={styles.roleSwitchCard}>
        <AppText variant="h3">Work on Workdo</AppText>
        <AppText variant="caption" color={Colors.textSecondary}>
          {isWorker
            ? 'Switch between booking services and managing your professional jobs.'
            : 'Offer local services, receive nearby job requests, and track earnings.'}
        </AppText>
        {isWorker ? (
          <Button
            title="Switch to Worker Mode"
            onPress={handleSwitchToWorker}
            leftIcon={<Ionicons name="swap-horizontal" size={18} color="#FFFFFF" />}
          />
        ) : (
          <Button
            title="Become a Service Professional"
            onPress={() => router.push('/worker-onboarding')}
          />
        )}

        {isAdmin ? (
          <Button
            title="Open Admin Console"
            variant="outline"
            onPress={async () => {
              await switchAppMode('admin');
              router.replace('/(admin)');
            }}
          />
        ) : null}
      </Card>

      <Card style={styles.menuCard}>
        <MenuItem
          icon="location-outline"
          label="Saved Addresses"
          subtitle="Manage home, office, and family addresses"
          onPress={() => router.push('/addresses')}
        />
        <MenuItem
          icon="card-outline"
          label="Payment History"
          subtitle="Invoices, UPI/card receipts, and refunds"
          onPress={() => router.push('/payments')}
        />
        <MenuItem
          icon="notifications-outline"
          label="Notifications"
          subtitle="Booking updates, quotes, and reminders"
          onPress={() => router.push('/notifications')}
        />
        <MenuItem
          icon="help-buoy-outline"
          label="Help & Support"
          subtitle="Raise or track a support ticket"
          onPress={() => router.push('/support')}
        />
      </Card>

      {/* App Preferences */}
      <Card style={styles.prefCard}>
        <View style={styles.prefRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyMedium">Haptic Feedback</AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              Subtle touch vibrations for booking confirmations and toggles
            </AppText>
          </View>
          <Switch
            value={hapticsEnabled}
            onValueChange={setHapticsEnabled}
            trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
            thumbColor={hapticsEnabled ? Colors.primary : '#FFFFFF'}
          />
        </View>
      </Card>

      <View style={styles.footerActions}>
        <Button
          title="Log Out"
          variant="outline"
          onPress={signOut}
          leftIcon={<Ionicons name="log-out-outline" size={18} color={Colors.primary} />}
        />
        <Button
          title="Request Account Deletion"
          variant="ghost"
          onPress={() => setDeleteOpen(true)}
        />
      </View>

      <ConfirmationSheet
        visible={deleteOpen}
        title="Request Account Deletion?"
        message="Your account will be queued for deletion once any active bookings or disputes are settled."
        confirmLabel="Submit Request"
        destructive
        loading={deleting}
        onConfirm={handleDeleteAccount}
        onCancel={() => setDeleteOpen(false)}
      >
        <Input
          label="Reason (Optional)"
          placeholder="Tell us why you are leaving"
          value={deleteReason}
          onChangeText={setDeleteReason}
        />
      </ConfirmationSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    gap: Spacing.md,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  editForm: {
    gap: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  langRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  langBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBtnActive: {
    backgroundColor: Colors.primary,
  },
  roleSwitchCard: {
    gap: Spacing.sm,
  },
  menuCard: {
    padding: Spacing.sm,
    gap: 4,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBody: {
    flex: 1,
    gap: 2,
  },
  prefCard: {
    paddingVertical: Spacing.md,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  footerActions: {
    gap: Spacing.sm,
  },
});
