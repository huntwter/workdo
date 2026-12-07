import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDateTime } from '@/domain/i18n';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminUpsertCategory,
  adminUpsertServiceArea,
  fetchAdminAuditLogs,
} from '@/services/admin';
import { fetchServiceAreas, fetchServiceCategories } from '@/services/marketplace';
import { Colors, Spacing } from '@/theme/tokens';
import type { AdminAuditLogRow, ServiceAreaRow, ServiceCategoryRow } from '@/types/database';

export default function AdminSettingsScreen() {
  const router = useRouter();
  const { isConfigured, switchAppMode, signOut } = useAuth();
  const { showToast } = useToast();

  const [categories, setCategories] = useState<ServiceCategoryRow[]>([]);
  const [areas, setAreas] = useState<ServiceAreaRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Add City form
  const [newCity, setNewCity] = useState('');
  const [newState, setNewState] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newPinPrefix, setNewPinPrefix] = useState('');

  // Add Category form
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');

  const load = useCallback(async () => {
    if (!isConfigured) return;
    try {
      const [cats, ars, logs] = await Promise.all([
        fetchServiceCategories(),
        fetchServiceAreas(),
        fetchAdminAuditLogs(),
      ]);
      setCategories(cats);
      setAreas(ars);
      setAuditLogs(logs);
    } finally {
      setRefreshing(false);
    }
  }, [isConfigured]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddCity = async () => {
    if (!newCity.trim() || !newState.trim() || !newPinPrefix.trim()) {
      showToast('Enter city, state, and PIN prefix', 'error');
      return;
    }
    try {
      await adminUpsertServiceArea({
        city: newCity.trim(),
        state: newState.trim(),
        areaName: newArea.trim() || `${newCity.trim()} Metro`,
        pinCodePrefix: newPinPrefix.trim(),
        centerLat: 20.5937,
        centerLng: 78.9629,
        radiusKm: 30,
        isActive: true,
      });
      setNewCity('');
      setNewState('');
      setNewArea('');
      setNewPinPrefix('');
      showToast('City service area saved', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save city', 'error');
    }
  };

  const handleAddCategory = async () => {
    if (!newCatName.trim() || !newCatSlug.trim()) {
      showToast('Enter category name and slug', 'error');
      return;
    }
    try {
      await adminUpsertCategory({
        name: newCatName.trim(),
        slug: newCatSlug.trim().toLowerCase().replace(/\s+/g, '-'),
        iconName: 'construct-outline',
        description: `${newCatName.trim()} local professionals`,
        defaultPricingType: 'quotation',
        baseVisitFeePaise: 19900,
        startingPricePaise: 29900,
        isPopular: false,
        isActive: true,
      });
      setNewCatName('');
      setNewCatSlug('');
      showToast('Service category saved', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add category', 'error');
    }
  };

  return (
    <Screen
      keyboardAware
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <AppText variant="h1">Catalog, Cities & Audit Logs</AppText>

      <Card style={styles.card}>
        <AppText variant="h3">Service Categories ({categories.length})</AppText>
        <View style={styles.tagsWrap}>
          {categories.map((c) => (
            <StatusBadge key={c.id} label={c.name} tone="info" />
          ))}
        </View>
        <Input
          label="New Category Name"
          placeholder="e.g. Solar Technician"
          value={newCatName}
          onChangeText={setNewCatName}
        />
        <Input
          label="Slug"
          placeholder="e.g. solar-technician"
          value={newCatSlug}
          onChangeText={setNewCatSlug}
          autoCapitalize="none"
        />
        <Button title="Add Service Category" compact onPress={handleAddCategory} />
      </Card>

      <Card style={styles.card}>
        <AppText variant="h3">Supported Cities ({areas.length})</AppText>
        {areas.map((a) => (
          <View key={a.id} style={styles.rowBetween}>
            <AppText variant="bodyMedium">
              {a.city}, {a.state}
            </AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              PIN {a.pin_code_prefix}xxx • {a.radius_km} km
            </AppText>
          </View>
        ))}
        <Input label="City" value={newCity} onChangeText={setNewCity} placeholder="Jaipur" />
        <Input label="State" value={newState} onChangeText={setNewState} placeholder="Rajasthan" />
        <Input label="Area Name" value={newArea} onChangeText={setNewArea} placeholder="Jaipur City" />
        <Input
          label="PIN Code Prefix"
          value={newPinPrefix}
          onChangeText={setNewPinPrefix}
          placeholder="302"
          keyboardType="number-pad"
        />
        <Button title="Add City" compact onPress={handleAddCity} />
      </Card>

      <Card style={styles.card}>
        <AppText variant="h3">Recent Admin Audit Logs</AppText>
        {auditLogs.slice(0, 15).map((log) => (
          <View key={log.id} style={styles.logItem}>
            <AppText variant="bodyMedium">
              {log.action} ({log.target_table})
            </AppText>
            <AppText variant="caption" color={Colors.textMuted}>
              {formatIstDateTime(log.created_at)} {log.reason ? `• ${log.reason}` : ''}
            </AppText>
          </View>
        ))}
      </Card>

      <View style={styles.footer}>
        <Button
          title="Return to Customer App"
          variant="outline"
          onPress={async () => {
            await switchAppMode('customer');
            router.replace('/(customer)');
          }}
        />
        <Button title="Log Out" variant="secondary" onPress={signOut} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logItem: {
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  footer: { gap: Spacing.sm },
});
