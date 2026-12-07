import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import { PriceBreakdown } from '@/components/domain/PriceBreakdown';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { formatIstDate, getIstDateKey, getIstOffsetDate, parseIstDateKey } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { createIdempotencyKey, isValidIndianPinCode } from '@/domain/validation';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useUserLocation } from '@/providers/LocationProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  createServiceRequest,
  fetchCustomerAddresses,
  fetchServiceCategories,
  matchNearbyWorkers,
  uploadBookingPhoto,
} from '@/services/marketplace';
import { dispatchQueuedNotifications } from '@/services/notifications';
import { Colors, MotionTokens, Radius, Spacing } from '@/theme/tokens';
import type {
  CustomerAddressRow,
  MatchedWorkerSummary,
  ServiceCategoryRow,
  ServiceRequestRow,
} from '@/types/database';

const DRAFT_STORAGE_KEY = 'workdo_booking_draft_v1';

const TIME_SLOTS = [
  '08:00 AM - 10:00 AM',
  '10:00 AM - 12:00 PM',
  '12:00 PM - 03:00 PM',
  '03:00 PM - 06:00 PM',
  '06:00 PM - 08:00 PM',
];

const STEP_TITLES = [
  'Service',
  'Details',
  'Address',
  'Schedule',
  'Confirm',
];

export default function CreateBookingWizardScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    categoryId?: string;
    preferredWorkerId?: string;
    workerServiceId?: string;
  }>();
  const { isConfigured } = useAuth();
  const { selectedLocation } = useUserLocation();
  const { triggerHaptic } = usePreferences();
  const { showToast } = useToast();
  const reducedMotion = useReducedMotion();

  const [step, setStep] = useState(1);
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey('req'));

  const [categoryId, setCategoryId] = useState(params.categoryId ?? '');
  const [problemDescription, setProblemDescription] = useState('');
  const [localPhotoUris, setLocalPhotoUris] = useState<string[]>([]);

  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [useManualAddress, setUseManualAddress] = useState(false);
  const [addrLine1, setAddrLine1] = useState('');
  const [landmark, setLandmark] = useState('');
  const [locality, setLocality] = useState(selectedLocation.locality);
  const [city, setCity] = useState(selectedLocation.city);
  const [stateName, setStateName] = useState(selectedLocation.state);
  const [pinCode, setPinCode] = useState(selectedLocation.pinCode);

  const [selectedDate, setSelectedDate] = useState<Date>(() => getIstOffsetDate(0));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(TIME_SLOTS[1]);
  const [preferredWorkerId, setPreferredWorkerId] = useState<string | null>(
    params.preferredWorkerId ?? null
  );

  const [submitting, setSubmitting] = useState(false);
  const [createdRequest, setCreatedRequest] = useState<ServiceRequestRow | null>(null);
  const [nearbyWorkers, setNearbyWorkers] = useState<MatchedWorkerSummary[]>([]);

  const initialFetcher = useCallback(async () => {
    const [cats, addrs, rawDraft] = await Promise.all([
      fetchServiceCategories(),
      fetchCustomerAddresses(),
      AsyncStorage.getItem(DRAFT_STORAGE_KEY).catch(() => null),
    ]);
    return { cats, addrs, rawDraft };
  }, []);

  const { data: initData } = useAsyncResource(initialFetcher, isConfigured);
  const categories: ServiceCategoryRow[] = initData?.cats ?? [];
  const addresses: CustomerAddressRow[] = initData?.addrs ?? [];

  const draftHydratedRef = useRef(false);

  // Restore saved draft or default selections once initData arrives
  useEffect(() => {
    if (!initData || draftHydratedRef.current) return;
    draftHydratedRef.current = true;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (initData.rawDraft && !params.categoryId && !params.preferredWorkerId) {
        try {
          const d = JSON.parse(initData.rawDraft);
          if (d.categoryId) setCategoryId(d.categoryId);
          if (d.problemDescription) setProblemDescription(d.problemDescription);
          if (Array.isArray(d.localPhotoUris)) setLocalPhotoUris(d.localPhotoUris);
          if (d.selectedAddressId) setSelectedAddressId(d.selectedAddressId);
          if (typeof d.useManualAddress === 'boolean') setUseManualAddress(d.useManualAddress);
          if (d.addrLine1) setAddrLine1(d.addrLine1);
          if (d.landmark) setLandmark(d.landmark);
          if (d.locality) setLocality(d.locality);
          if (d.city) setCity(d.city);
          if (d.stateName) setStateName(d.stateName);
          if (d.pinCode) setPinCode(d.pinCode);
          if (d.selectedSlot) setSelectedSlot(d.selectedSlot);
          if (typeof d.selectedDateIso === 'string') {
            const parsedDate = parseIstDateKey(d.selectedDateIso);
            if (parsedDate) setSelectedDate(parsedDate);
          }
          if (typeof d.preferredWorkerId === 'string' || d.preferredWorkerId === null) {
            setPreferredWorkerId(d.preferredWorkerId);
          }
          if (d.step && d.step >= 1 && d.step <= 5) setStep(d.step);
          if (d.idempotencyKey) setIdempotencyKey(d.idempotencyKey);
          return;
        } catch {
          // ignore malformed draft
        }
      }
      if (initData.cats[0]) {
        const defaultCatId = initData.cats[0].id;
        setCategoryId((prev) => prev || defaultCatId);
      }
      if (initData.addrs[0]) {
        const defaultAddrId = initData.addrs[0].id;
        setSelectedAddressId((prev) => prev ?? defaultAddrId);
      } else {
        setUseManualAddress(true);
      }
    });
    return () => {
      active = false;
    };
  }, [initData, params.categoryId, params.preferredWorkerId]);

  // Persist booking progress continuously so restarting mid-flow preserves inputs
  useEffect(() => {
    if (!initData || !draftHydratedRef.current || createdRequest) return;
    const draft = {
      step,
      idempotencyKey,
      categoryId,
      problemDescription,
      localPhotoUris,
      selectedAddressId,
      useManualAddress,
      addrLine1,
      landmark,
      locality,
      city,
      stateName,
      pinCode,
      selectedDateIso: getIstDateKey(selectedDate),
      selectedSlot,
      preferredWorkerId,
    };
    AsyncStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft)).catch(() => {});
  }, [
    addrLine1,
    categoryId,
    city,
    createdRequest,
    idempotencyKey,
    initData,
    landmark,
    localPhotoUris,
    locality,
    pinCode,
    preferredWorkerId,
    problemDescription,
    selectedAddressId,
    selectedDate,
    selectedSlot,
    stateName,
    step,
    useManualAddress,
  ]);

  useEffect(() => {
    if (!isConfigured || !categoryId) return;
    let active = true;
    matchNearbyWorkers({
      categoryId,
      city,
      lat: selectedLocation.coordinates?.latitude ?? null,
      lng: selectedLocation.coordinates?.longitude ?? null,
      limit: 10,
    })
      .then((res) => {
        if (active) setNearbyWorkers(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [categoryId, city, isConfigured, selectedLocation.coordinates]);

  const handleAddPhoto = async (useCamera = false) => {
    if (localPhotoUris.length >= 4) {
      showToast('Maximum 4 photos allowed', 'info');
      return;
    }
    if (useCamera) {
      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        showToast('Camera permission denied; choose from gallery or continue without photos', 'warning');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({ quality: 0.75 });
      if (!res.canceled && res.assets?.[0]?.uri) {
        setLocalPhotoUris((prev) => [...prev, res.assets[0].uri]);
      }
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Media permission denied; you can continue without photos', 'warning');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setLocalPhotoUris((prev) => [...prev, res.assets[0].uri]);
    }
  };

  const selectedCategory = categories.find((c) => c.id === categoryId);

  const validateStepAndNext = () => {
    if (step === 1 && !categoryId) {
      showToast('Select a service category', 'error');
      return;
    }
    if (step === 2 && problemDescription.trim().length < 5) {
      showToast('Please briefly describe the issue (at least 5 characters)', 'error');
      return;
    }
    if (step === 3) {
      if (!useManualAddress && !selectedAddressId) {
        showToast('Select a saved address or enter one manually', 'error');
        return;
      }
      if (useManualAddress) {
        if (addrLine1.trim().length < 4 || !locality.trim() || !city.trim() || !stateName.trim()) {
          showToast('Complete all required Indian address fields', 'error');
          return;
        }
        if (!isValidIndianPinCode(pinCode)) {
          showToast('Enter a valid 6-digit Indian PIN code', 'error');
          return;
        }
      }
    }
    triggerHaptic('selection');
    setStep((s) => Math.min(5, s + 1));
  };

  const handleConfirmSubmit = async () => {
    if (!categoryId) return;
    setSubmitting(true);
    try {
      const uploadedPaths: string[] = [];
      for (const uri of localPhotoUris) {
        const path = await uploadBookingPhoto(uri);
        uploadedPaths.push(path);
      }

      const isoDate = getIstDateKey(selectedDate);
      const req = await createServiceRequest({
        idempotencyKey,
        categoryId,
        workerServiceId: params.workerServiceId ?? null,
        preferredWorkerId,
        addressId: useManualAddress ? null : selectedAddressId,
        addressSnapshot: useManualAddress
          ? {
              label: 'Custom Address',
              address_line1: addrLine1.trim(),
              landmark: landmark.trim() || null,
              locality: locality.trim(),
              city: city.trim(),
              state: stateName.trim(),
              pin_code: pinCode.trim(),
              latitude: selectedLocation.coordinates?.latitude ?? null,
              longitude: selectedLocation.coordinates?.longitude ?? null,
            }
          : null,
        problemDescription: problemDescription.trim(),
        photoUrls: uploadedPaths,
        preferredDate: isoDate,
        preferredSlot: selectedSlot,
      });

      for (const wid of req.matched_worker_ids ?? []) {
        dispatchQueuedNotifications(wid).catch(() => {});
      }

      await AsyncStorage.removeItem(DRAFT_STORAGE_KEY).catch(() => {});
      triggerHaptic('success');
      setCreatedRequest(req);
    } catch (err) {
      triggerHaptic('error');
      showToast(err instanceof Error ? err.message : 'Unable to submit booking request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdRequest) {
    return (
      <Screen>
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(MotionTokens.durations.normal)}
        >
          <Card style={styles.successCard}>
            <View style={styles.successCircle}>
              <Ionicons name="checkmark-done" size={32} color="#FFFFFF" />
            </View>
            <AppText variant="h1" style={styles.centerText}>
              Request Sent!
            </AppText>
            <AppText variant="body" color={Colors.textSecondary} style={styles.centerText}>
              Your {selectedCategory?.name ?? 'service'} request for{' '}
              {createdRequest.public_area_label} was sent to{' '}
              {createdRequest.matched_worker_ids.length} verified professional(s).
            </AppText>
            <View style={styles.successMeta}>
              <AppText variant="caption" color={Colors.textSecondary}>
                Preferred Slot: {createdRequest.preferred_date} • {createdRequest.preferred_slot}
              </AppText>
            </View>
            <Button
              title="Track Request & Quotes"
              onPress={() => router.replace('/(customer)/bookings')}
            />
            <Button
              title="Back to Home"
              variant="outline"
              onPress={() => router.replace('/(customer)')}
            />
          </Card>
        </Animated.View>
      </Screen>
    );
  }

  return (
    <Screen keyboardAware>
      {/* Visual Progress Stepper */}
      <View style={styles.stepperWrap}>
        <View style={styles.stepper}>
          {STEP_TITLES.map((title, idx) => {
            const num = idx + 1;
            const active = num <= step;
            return (
              <View key={title} style={styles.stepItem}>
                <View
                  style={[
                    styles.stepBar,
                    active ? styles.stepBarActive : styles.stepBarIdle,
                  ]}
                />
                <AppText
                  variant="caption"
                  color={num === step ? Colors.primary : Colors.textMuted}
                  style={styles.stepCaption}
                >
                  {title}
                </AppText>
              </View>
            );
          })}
        </View>
      </View>

      <Animated.View
        key={`step-${step}`}
        entering={
          reducedMotion
            ? undefined
            : FadeInRight.duration(MotionTokens.durations.fast)
        }
      >
        {step === 1 ? (
          <Card style={styles.card}>
            <AppText variant="h2">1. Select Service Category</AppText>
            <View style={styles.catList}>
              {categories.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    triggerHaptic('selection');
                    setCategoryId(c.id);
                  }}
                  style={[styles.selectItem, categoryId === c.id && styles.selectItemActive]}
                >
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyMedium">{c.name}</AppText>
                    <AppText variant="caption" color={Colors.textSecondary}>
                      {c.description}
                    </AppText>
                  </View>
                  <AppText variant="label" color={Colors.primary}>
                    From {formatInrFromPaise(c.starting_price_paise)}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        {step === 2 ? (
          <Card style={styles.card}>
            <AppText variant="h2">2. Describe Problem & Photos</AppText>
            <Input
              label="What needs to be fixed or done?"
              placeholder="e.g. Kitchen sink tap is leaking continuously from the spindle..."
              value={problemDescription}
              onChangeText={setProblemDescription}
              multiline
              helperText="Clear details help professionals quote accurately without surprises."
            />
            <AppText variant="label" color={Colors.textSecondary}>
              ATTACH PHOTOS (OPTIONAL, MAX 4)
            </AppText>
            <View style={styles.photoBtnRow}>
              <Button
                title="Camera"
                variant="outline"
                compact
                onPress={() => handleAddPhoto(true)}
                leftIcon={<Ionicons name="camera-outline" size={16} color={Colors.primary} />}
                style={{ flex: 1 }}
              />
              <Button
                title="Photo Library"
                variant="outline"
                compact
                onPress={() => handleAddPhoto(false)}
                leftIcon={<Ionicons name="images-outline" size={16} color={Colors.primary} />}
                style={{ flex: 1 }}
              />
            </View>
            {localPhotoUris.length > 0 ? (
              <View style={styles.photosRow}>
                {localPhotoUris.map((uri, idx) => (
                  <Pressable
                    key={uri}
                    onPress={() =>
                      setLocalPhotoUris((prev) => prev.filter((_, i) => i !== idx))
                    }
                    style={styles.thumbWrap}
                  >
                    <Image source={{ uri }} style={styles.thumb} />
                    <View style={styles.removeBadge}>
                      <Ionicons name="close" size={12} color="#FFFFFF" />
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </Card>
        ) : null}

        {step === 3 ? (
          <Card style={styles.card}>
            <AppText variant="h2">3. Service Address</AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              Your exact street address stays private until a booking is confirmed.
            </AppText>

            {addresses.length > 0 ? (
              <View style={styles.catList}>
                {addresses.map((addr) => (
                  <Pressable
                    key={addr.id}
                    onPress={() => {
                      setUseManualAddress(false);
                      setSelectedAddressId(addr.id);
                      setCity(addr.city);
                    }}
                    style={[
                      styles.selectItem,
                      !useManualAddress && selectedAddressId === addr.id && styles.selectItemActive,
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodyMedium">{addr.label}</AppText>
                      <AppText variant="caption" color={Colors.textSecondary}>
                        {addr.address_line1}, {addr.locality}, {addr.city} - {addr.pin_code}
                      </AppText>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <Button
              title={useManualAddress ? 'Entering Manual Address Below' : '+ Enter Another Address'}
              variant="outline"
              compact
              onPress={() => setUseManualAddress((v) => !v)}
            />

            {useManualAddress ? (
              <View style={styles.catList}>
                <Input
                  label="Flat / House No. & Street"
                  value={addrLine1}
                  onChangeText={setAddrLine1}
                  placeholder="Flat 202, Sai Krupa Apts, 4th Cross"
                />
                <Input
                  label="Landmark (Optional)"
                  value={landmark}
                  onChangeText={setLandmark}
                  placeholder="Near Metro Pillar 42"
                />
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
              </View>
            ) : null}
          </Card>
        ) : null}

        {step === 4 ? (
          <Card style={styles.card}>
            <AppText variant="h2">4. Preferred Date & Time Slot</AppText>
            <View style={styles.photoBtnRow}>
              {[
                { label: 'Today', offset: 0 },
                { label: 'Tomorrow', offset: 1 },
                { label: '+2 Days', offset: 2 },
              ].map((opt) => {
                const candidate = getIstOffsetDate(opt.offset);
                const isSelected = getIstDateKey(selectedDate) === getIstDateKey(candidate);
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => {
                      triggerHaptic('selection');
                      setSelectedDate(candidate);
                    }}
                    style={[
                      styles.selectItem,
                      { flex: 1, justifyContent: 'center', paddingVertical: 10 },
                      isSelected && styles.selectItemActive,
                    ]}
                  >
                    <AppText variant="caption" color={isSelected ? Colors.primary : Colors.text}>
                      {opt.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <Button
              title={`Date: ${formatIstDate(getIstDateKey(selectedDate))}`}
              variant="outline"
              onPress={() => setShowDatePicker(true)}
              leftIcon={<Ionicons name="calendar-outline" size={18} color={Colors.primary} />}
            />

            {showDatePicker && Platform.OS !== 'web' ? (
              <DateTimePicker
                value={selectedDate}
                mode="date"
                minimumDate={getIstOffsetDate(0)}
                onChange={(_evt, d) => {
                  setShowDatePicker(Platform.OS === 'ios');
                  if (d) setSelectedDate(d);
                }}
              />
            ) : null}

            <AppText variant="label" color={Colors.textSecondary}>
              SELECT TIME WINDOW (IST)
            </AppText>
            <View style={styles.catList}>
              {TIME_SLOTS.map((slot) => (
                <Pressable
                  key={slot}
                  onPress={() => {
                    triggerHaptic('selection');
                    setSelectedSlot(slot);
                  }}
                  style={[styles.selectItem, selectedSlot === slot && styles.selectItemActive]}
                >
                  <AppText variant="bodyMedium">{slot}</AppText>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        {step === 5 ? (
          <View style={{ gap: Spacing.md }}>
            <Card style={styles.card}>
              <AppText variant="h2">5. Choose Professional & Confirm</AppText>
              <Pressable
                onPress={() => setPreferredWorkerId(null)}
                style={[styles.selectItem, preferredWorkerId === null && styles.selectItemActive]}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyMedium">Request Nearby Verified Professionals</AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    Fastest matching across {nearbyWorkers.length} approved pros in {city}
                  </AppText>
                </View>
              </Pressable>

              {nearbyWorkers.map((w) => (
                <Pressable
                  key={w.worker_id}
                  onPress={() => setPreferredWorkerId(w.worker_id)}
                  style={[
                    styles.selectItem,
                    preferredWorkerId === w.worker_id && styles.selectItemActive,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyMedium">{w.display_name}</AppText>
                    <AppText variant="caption" color={Colors.textSecondary}>
                      {w.experience_years} yrs • {w.working_locality} •{' '}
                      {w.total_reviews > 0 ? `${Number(w.avg_rating).toFixed(1)}★` : 'New'}
                    </AppText>
                  </View>
                  <AppText variant="label" color={Colors.primary}>
                    {w.starting_price_paise ? formatInrFromPaise(w.starting_price_paise) : 'Quote'}
                  </AppText>
                </Pressable>
              ))}
            </Card>

            <PriceBreakdown
              title="Estimated Initial Pricing"
              visitFeePaise={selectedCategory?.base_visit_fee_paise ?? 0}
              labourPaise={
                selectedCategory?.default_pricing_type === 'fixed'
                  ? selectedCategory.starting_price_paise
                  : 0
              }
              materialsPaise={0}
              additionalPaise={0}
              totalPaise={
                selectedCategory?.default_pricing_type === 'fixed'
                  ? selectedCategory.starting_price_paise
                  : selectedCategory?.base_visit_fee_paise ?? 0
              }
            />
            <AppText variant="caption" color={Colors.textMuted}>
              Final charges for quotation-based work require your explicit approval before work starts or becomes billable.
            </AppText>
          </View>
        ) : null}
      </Animated.View>

      <View style={styles.navRow}>
        {step > 1 ? (
          <Button
            title="Back"
            variant="secondary"
            onPress={() => setStep((s) => s - 1)}
            style={{ flex: 1 }}
            disabled={submitting}
          />
        ) : null}
        {step < 5 ? (
          <Button title="Continue" onPress={validateStepAndNext} style={{ flex: 2 }} />
        ) : (
          <Button
            title="Confirm Service Request"
            onPress={handleConfirmSubmit}
            loading={submitting}
            haptic="success"
            style={{ flex: 2 }}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepperWrap: { gap: Spacing.xs },
  stepper: { flexDirection: 'row', gap: 6 },
  stepItem: { flex: 1, gap: 4, alignItems: 'center' },
  stepBar: { width: '100%', height: 5, borderRadius: 3 },
  stepBarActive: { backgroundColor: Colors.primary },
  stepBarIdle: { backgroundColor: Colors.border },
  stepCaption: { fontSize: 11 },
  card: { gap: Spacing.md },
  catList: { gap: Spacing.sm },
  selectItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  selectItemActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  photoBtnRow: { flexDirection: 'row', gap: Spacing.sm },
  photosRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  thumbWrap: { position: 'relative' },
  thumb: { width: 72, height: 72, borderRadius: Radius.md },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRow: { flexDirection: 'row', gap: Spacing.md },
  successCard: {
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.xxl,
  },
  successCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerText: { textAlign: 'center' },
  successMeta: {
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
  },
});
