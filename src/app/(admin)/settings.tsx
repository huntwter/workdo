import { useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { formatIstDateTime } from '@/domain/i18n';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  adminUpsertCategory,
  adminUpsertServiceArea,
  fetchAdminAuditLogs,
} from '@/services/admin';
import { fetchServiceAreas, fetchServiceCategories } from '@/services/marketplace';
import { Colors, Spacing } from '@/theme/tokens';

export default function AdminSettingsScreen() {
  const router = useRouter();
  const { isConfigured, switchAppMode, signOut } = useAuth();
  const { showToast } = useToast();

  const [newCity, setNewCity] = useState('');
  const [newState, setNewState] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newPinPrefix, setNewPinPrefix] = useState('');

  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');

  const fetcher = useCallback(async () => {
    const [cats, ars, logs] = await Promise.all([
      fetchServiceCategories(),
      fetchServiceAreas(),
      fetchAdminAuditLogs(),
    ]);
    return { cats, ars, logs };
  }, []);

  const { data, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const categories = data?.cats ?? [];
  const areas = data?.ars ?? [];
  const auditLogs = data?.logs ?? [];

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
      await reload(false);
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
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add category', 'error');
    }
  };

  return (
    <Screen keyboardAware refreshing={refreshing} onRefresh={() => reload(true)}>
      <AppText variant="h1">Catalog, Cities & Audit Logs</AppText>

      <Card style={styles.card}>
        <AppText variant="h3">Service Categories ({categories.length})</AppText>
        {categories.map((c) => (
          <View key={c.id} style={styles.rowBetween}>
            <AppText variant="bodyMedium">{c.name}</AppText>
            <Switch
              value={c.is_active}
              onValueChange={(nextVal) =>
                adminUpsertCategory({
                  id: c.id,
                  slug: c.slug,
                  name: c.name,
                  iconName: c.icon_name,
                  description: c.description,
                  defaultPricingType: c.default_pricing_type,
                  baseVisitFeePaise: c.base_visit_fee_paise,
                  startingPricePaise: c.starting_price_paise,
                  isPopular: c.is_popular,
                  isActive: nextVal,
                })
                  .then(() => reload(false))
                  .catch((e) => showToast(e.message, 'error'))
              }
              trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
              thumbColor={c.is_active ? Colors.primary : '#FFFFFF'}
            />
          </View>
        ))}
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
            <View>
              <AppText variant="bodyMedium">
                {a.city}, {a.state}
              </AppText>
              <AppText variant="caption" color={Colors.textSecondary}>
                PIN {a.pin_code_prefix}xxx • {a.radius_km} km
              </AppText>
            </View>
            <Switch
              value={a.is_active}
              onValueChange={(nextVal) =>
                adminUpsertServiceArea({
                  id: a.id,
                  city: a.city,
                  state: a.state,
                  areaName: a.area_name,
                  pinCodePrefix: a.pin_code_prefix,
                  centerLat: a.center_lat,
                  centerLng: a.center_lng,
                  radiusKm: a.radius_km,
                  isActive: nextVal,
                })
                  .then(() => reload(false))
                  .catch((e) => showToast(e.message, 'error'))
              }
              trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
              thumbColor={a.is_active ? Colors.primary : '#FFFFFF'}
            />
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
