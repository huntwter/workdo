import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmationSheet } from '@/components/ui/ConfirmationSheet';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDate } from '@/domain/i18n';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { adminManageUserStatus, fetchAdminUsers } from '@/services/admin';
import { Colors, Spacing } from '@/theme/tokens';
import type { UserProfileRow, UserRow } from '@/types/database';

export default function AdminUsersScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<(UserRow & { profile?: UserProfileRow })[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [targetUser, setTargetUser] = useState<(UserRow & { profile?: UserProfileRow }) | null>(
    null
  );
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    try {
      const list = await fetchAdminUsers();
      setUsers(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load users', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isConfigured, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.profile?.full_name ?? '').toLowerCase().includes(q) ||
      (u.phone ?? '').toLowerCase().includes(q) ||
      (u.profile?.email ?? '').toLowerCase().includes(q)
    );
  });

  const handleConfirmToggle = async () => {
    if (!targetUser) return;
    const nextStatus = targetUser.account_status === 'suspended' ? 'active' : 'suspended';
    setSaving(true);
    try {
      await adminManageUserStatus(
        targetUser.id,
        nextStatus,
        reason.trim() || `Admin updated account status to ${nextStatus}`
      );
      setTargetUser(null);
      setReason('');
      showToast(`User account set to ${nextStatus}`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <AppText variant="h1">Customer & User Accounts</AppText>
      <Input
        placeholder="Filter by name, phone, or email..."
        value={search}
        onChangeText={setSearch}
      />

      {loading ? (
        <LoadingCardSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No users found"
          description="Registered users will appear here."
        />
      ) : (
        <View style={styles.stack}>
          {filtered.map((u) => (
            <Card key={u.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <AppText variant="h3">{u.profile?.full_name ?? 'Workdo User'}</AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    {u.phone ?? u.profile?.email ?? u.id.slice(0, 8)} • Joined{' '}
                    {formatIstDate(u.created_at)}
                  </AppText>
                </View>
                <StatusBadge
                  label={u.account_status.toUpperCase()}
                  tone={
                    u.account_status === 'active'
                      ? 'success'
                      : u.account_status === 'deletion_requested'
                      ? 'warning'
                      : 'error'
                  }
                />
              </View>
              <Button
                title={u.account_status === 'suspended' ? 'Reactivate Account' : 'Suspend Account'}
                variant={u.account_status === 'suspended' ? 'outline' : 'danger'}
                compact
                onPress={() => setTargetUser(u)}
              />
            </Card>
          ))}
        </View>
      )}

      <ConfirmationSheet
        visible={Boolean(targetUser)}
        title={
          targetUser?.account_status === 'suspended'
            ? 'Reactivate User Account?'
            : 'Suspend User Account?'
        }
        message={`This action is recorded in admin audit logs for ${
          targetUser?.profile?.full_name ?? 'this user'
        }.`}
        confirmLabel="Confirm Action"
        destructive={targetUser?.account_status !== 'suspended'}
        loading={saving}
        onConfirm={handleConfirmToggle}
        onCancel={() => setTargetUser(null)}
      >
        <Input
          label="Audit Reason"
          placeholder="Enter reason for account change..."
          value={reason}
          onChangeText={setReason}
        />
      </ConfirmationSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.md },
  card: { gap: Spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
});
