import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { addressInputSchema } from '@/domain/validation';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  deleteCustomerAddress,
  fetchCustomerAddresses,
  upsertCustomerAddress,
} from '@/services/marketplace';
import { Spacing } from '@/theme/tokens';
import { Colors } from '@/theme/tokens';

export default function AddressesScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);

  const [label, setLabel] = useState('Home');
  const [line1, setLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [locality, setLocality] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [stateName, setStateName] = useState('Karnataka');
  const [pinCode, setPinCode] = useState('');
  const [saving, setSaving] = useState(false);

  const fetcher = useCallback(() => fetchCustomerAddresses(), []);
  const { data: addressesData, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const addresses = addressesData ?? [];

  const handleSave = async () => {
    const parsed = addressInputSchema.safeParse({
      label,
      address_line1: line1,
      landmark: landmark || null,
      locality,
      city,
      state: stateName,
      pin_code: pinCode,
      is_default: addresses.length === 0,
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message ?? 'Invalid address', 'error');
      return;
    }

    setSaving(true);
    try {
      await upsertCustomerAddress({
        label: parsed.data.label,
        recipient_name: null,
        contact_phone: null,
        address_line1: parsed.data.address_line1,
        address_line2: null,
        landmark: parsed.data.landmark ?? null,
        locality: parsed.data.locality,
        city: parsed.data.city,
        state: parsed.data.state,
        pin_code: parsed.data.pin_code,
        latitude: null,
        longitude: null,
        is_default: parsed.data.is_default ?? false,
      });
      setShowForm(false);
      setLine1('');
      setLandmark('');
      setLocality('');
      setPinCode('');
      showToast('Address saved', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save address', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen keyboardAware refreshing={refreshing} onRefresh={() => reload(true)}>
      <View style={styles.headerRow}>
        <AppText variant="h1">Saved Addresses</AppText>
        <Button
          title={showForm ? 'Cancel' : '+ Add New'}
          compact
          onPress={() => setShowForm((v) => !v)}
        />
      </View>

      {showForm ? (
        <Card style={styles.card}>
          <Input label="Address Label (Home / Work)" value={label} onChangeText={setLabel} />
          <Input label="Flat, House No., Building, Street" value={line1} onChangeText={setLine1} />
          <Input label="Landmark (Optional)" value={landmark} onChangeText={setLandmark} />
          <Input label="Locality / Area" value={locality} onChangeText={setLocality} />
          <Input label="City" value={city} onChangeText={setCity} />
          <Input label="State" value={stateName} onChangeText={setStateName} />
          <Input
            label="6-Digit PIN Code"
            value={pinCode}
            onChangeText={setPinCode}
            keyboardType="number-pad"
            maxLength={6}
          />
          <Button title="Save Address" onPress={handleSave} loading={saving} />
        </Card>
      ) : null}

      {addresses.length === 0 ? (
        <EmptyState
          icon="location-outline"
          title="No saved addresses"
          description="Add your Indian home or office address for faster checkout."
        />
      ) : (
        <View style={styles.stack}>
          {addresses.map((addr) => (
            <Card key={addr.id} style={styles.card}>
              <View style={styles.headerRow}>
                <AppText variant="h3">{addr.label}</AppText>
                {addr.is_default ? <StatusBadge label="DEFAULT" tone="success" /> : null}
              </View>
              <AppText variant="body" color={Colors.textSecondary}>
                {addr.address_line1}, {addr.locality}, {addr.city}, {addr.state} - {addr.pin_code}
              </AppText>
              <View style={styles.btnRow}>
                {!addr.is_default ? (
                  <Button
                    title="Set Default"
                    variant="outline"
                    compact
                    onPress={() => upsertCustomerAddress({ ...addr, is_default: true }).then(() => reload(false))}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <Button
                  title="Delete"
                  variant="secondary"
                  compact
                  onPress={() => deleteCustomerAddress(addr.id).then(() => reload(false))}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  card: { gap: Spacing.md },
  stack: { gap: Spacing.md },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
});
