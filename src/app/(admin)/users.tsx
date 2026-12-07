import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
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
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { adminManageUserStatus, fetchAdminUsers } from '@/services/admin';
import { Colors, Spacing } from '@/theme/tokens';
import type { UserProfileRow, UserRow } from '@/types/database';

export default function AdminUsersScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [targetUser, setTargetUser] = useState<(UserRow & { profile?: UserProfileRow }) | null>(
    null
  );
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const fetcher = useCallback(() => fetchAdminUsers(), []);
  const { data, loading, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const users = useMemo(() => data ?? [], [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.profile?.full_name ?? '').toLowerCase().includes(q) ||
        (u.phone ?? '').toLowerCase().includes(q) ||
        (u.profile?.email ?? '').toLowerCase().includes(q)
    );
  }, [search, users]);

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
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scrollable={false} contentStyle={styles.screenBody}>
      <FlatList
        data={loading ? [] : filtered}
        keyExtractor={(u) => u.id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <AppText variant="h1">Customer & User Accounts</AppText>
            <Input
              placeholder="Filter by name, phone, or email..."
              value={search}
              onChangeText={setSearch}
            />
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => reload(true)}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
        renderItem={({ item: u }) => (
          <Card style={styles.card}>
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
        )}
        ListEmptyComponent={
          loading ? (
            <LoadingCardSkeleton />
          ) : (
            <EmptyState
              icon="people-outline"
              title="No users found"
              description="Registered users will appear here."
            />
          )
        }
      />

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
  screenBody: { padding: 0 },
  listContent: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  headerBlock: { gap: Spacing.md },
  card: { gap: Spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
});
