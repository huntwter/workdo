import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_CITY_COORDS, type IndianLocationSelection } from '@/domain/location';
import { isValidIndianPinCode } from '@/domain/validation';
import { useToast } from '@/providers/ToastProvider';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { CustomerAddressRow } from '@/types/database';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { AppText } from '../ui/Typography';

interface LocationPickerModalProps {
  visible: boolean;
  onClose: () => void;
  savedAddresses: CustomerAddressRow[];
  currentLocation: IndianLocationSelection;
  gpsLoading: boolean;
  onUseGps: () => Promise<IndianLocationSelection | null>;
  onSelectLocation: (loc: IndianLocationSelection) => Promise<void>;
}

function LocationPickerBody({
  onClose,
  savedAddresses,
  currentLocation,
  gpsLoading,
  onUseGps,
  onSelectLocation,
}: Omit<LocationPickerModalProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [city, setCity] = useState(currentLocation.city);
  const [stateName, setStateName] = useState(currentLocation.state);
  const [locality, setLocality] = useState(currentLocation.locality);
  const [pinCode, setPinCode] = useState(currentLocation.pinCode);
  const [showMapPreview, setShowMapPreview] = useState(false);

  const handleGps = async () => {
    const loc = await onUseGps();
    if (!loc) {
      showToast('Location permission not granted. You can enter your area manually below.', 'warning');
      return;
    }
    showToast(`Location set to ${loc.label}`, 'success');
    onClose();
  };

  const handleApplyManual = async () => {
    if (!locality.trim() || !city.trim() || !stateName.trim()) {
      showToast('Please enter locality, city, and state', 'error');
      return;
    }
    if (!isValidIndianPinCode(pinCode)) {
      showToast('Enter a valid 6-digit Indian PIN code', 'error');
      return;
    }

    const cityPreset = DEFAULT_CITY_COORDS[city.trim()];
    await onSelectLocation({
      label: `${locality.trim()}, ${city.trim()}`,
      locality: locality.trim(),
      city: city.trim(),
      state: stateName.trim(),
      pinCode: pinCode.trim(),
      coordinates: cityPreset?.coords ?? currentLocation.coordinates ?? null,
    });
    onClose();
  };

  const renderMapSection = () => {
    if (!showMapPreview || Platform.OS === 'web') return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const MapView = require('react-native-maps').default;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Marker } = require('react-native-maps');
      const coords = currentLocation.coordinates ?? DEFAULT_CITY_COORDS.Bengaluru.coords;
      return (
        <View style={styles.mapContainer}>
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: coords.latitude,
              longitude: coords.longitude,
              latitudeDelta: 0.03,
              longitudeDelta: 0.03,
            }}
            onPress={(e: { nativeEvent: { coordinate: { latitude: number; longitude: number } } }) => {
              const c = e.nativeEvent.coordinate;
              onSelectLocation({
                ...currentLocation,
                coordinates: { latitude: c.latitude, longitude: c.longitude },
              });
              showToast('Map pin updated', 'info');
            }}
          >
            <Marker coordinate={coords} title={currentLocation.label} />
          </MapView>
        </View>
      );
    } catch {
      return (
        <AppText variant="caption" color={Colors.textMuted}>
          Map preview unavailable in this runtime; manual PIN & area selection works normally.
        </AppText>
      );
    }
  };

  return (
    <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 12, 24) }]}>
      <View style={styles.header}>
        <AppText variant="h2">Choose Service Location</AppText>
        <Pressable onPress={onClose} hitSlop={10}>
          <Ionicons name="close" size={24} color={Colors.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Button
          title={gpsLoading ? 'Detecting GPS location...' : 'Use Current GPS Location'}
          variant="outline"
          onPress={handleGps}
          loading={gpsLoading}
          leftIcon={<Ionicons name="locate-outline" size={18} color={Colors.primary} />}
        />

        {Platform.OS !== 'web' ? (
          <Button
            title={showMapPreview ? 'Hide Map Pin Picker' : 'Pick Area on Map (Optional)'}
            variant="secondary"
            compact
            onPress={() => setShowMapPreview((v) => !v)}
          />
        ) : null}

        {renderMapSection()}

        {savedAddresses.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="label" color={Colors.textSecondary}>
              SAVED ADDRESSES
            </AppText>
            {savedAddresses.map((addr) => (
              <Pressable
                key={addr.id}
                onPress={async () => {
                  await onSelectLocation({
                    label: `${addr.locality}, ${addr.city}`,
                    locality: addr.locality,
                    city: addr.city,
                    state: addr.state,
                    pinCode: addr.pin_code,
                    coordinates:
                      addr.latitude && addr.longitude
                        ? { latitude: addr.latitude, longitude: addr.longitude }
                        : null,
                  });
                  onClose();
                }}
                style={styles.savedItem}
              >
                <Ionicons name="home-outline" size={18} color={Colors.primary} />
                <View style={styles.savedText}>
                  <AppText variant="bodyMedium">{addr.label}</AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    {addr.address_line1}, {addr.locality}, {addr.city} - {addr.pin_code}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.section}>
          <AppText variant="label" color={Colors.textSecondary}>
            QUICK CITY PRESETS
          </AppText>
          <View style={styles.chips}>
            {Object.entries(DEFAULT_CITY_COORDS).map(([cityName, meta]) => (
              <Pressable
                key={cityName}
                onPress={() => {
                  setCity(cityName);
                  setStateName(meta.state);
                  setLocality(cityName);
                  setPinCode(`${meta.pinPrefix}001`);
                }}
                style={[styles.chip, city === cityName && styles.chipActive]}
              >
                <AppText
                  variant="caption"
                  color={city === cityName ? '#FFFFFF' : Colors.text}
                >
                  {cityName}
                </AppText>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="label" color={Colors.textSecondary}>
            MANUAL AREA & PIN CODE
          </AppText>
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
          <Button title="Apply Location" onPress={handleApplyManual} />
        </View>
      </ScrollView>
    </View>
  );
}

export function LocationPickerModal(props: LocationPickerModalProps) {
  return (
    <Modal visible={props.visible} animationType="slide" transparent onRequestClose={props.onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.scrim} onPress={props.onClose} />
        {props.visible ? (
          <LocationPickerBody
            key={`${props.currentLocation.city}-${props.currentLocation.pinCode}`}
            onClose={props.onClose}
            savedAddresses={props.savedAddresses}
            currentLocation={props.currentLocation}
            gpsLoading={props.gpsLoading}
            onUseGps={props.onUseGps}
            onSelectLocation={props.onSelectLocation}
          />
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: Colors.overlay,
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    maxHeight: '88%',
    paddingTop: Spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  body: {
    padding: Spacing.xl,
    gap: Spacing.lg,
  },
  section: {
    gap: Spacing.sm,
  },
  savedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  savedText: {
    flex: 1,
    gap: 2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: {
    backgroundColor: Colors.primary,
  },
  mapContainer: {
    height: 180,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  map: {
    flex: 1,
  },
});
