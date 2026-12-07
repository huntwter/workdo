import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatInrFromPaise, rupeesToPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useToast } from '@/providers/ToastProvider';
import { fetchServiceCategories } from '@/services/marketplace';
import {
  deleteWorkerService,
  fetchMyWorkerAvailability,
  fetchMyWorkerDocuments,
  fetchMyWorkerServices,
  saveWorkerAvailability,
  toggleWorkerServiceActive,
  uploadWorkerDocument,
  upsertWorkerService,
} from '@/services/worker';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { PricingType, WorkerAvailabilityRow, WorkerDocumentRow } from '@/types/database';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function WorkerProfileScreen() {
  const router = useRouter();
  const { userContext, isConfigured, switchAppMode, signOut } = useAuth();
  const { hapticsEnabled, setHapticsEnabled } = usePreferences();
  const { showToast } = useToast();

  const [availability, setAvailability] = useState<
    { dayOfWeek: number; startTime: string; endTime: string; isAvailable: boolean }[]
  >(
    DAYS.map((_, idx) => ({
      dayOfWeek: idx,
      startTime: '08:00:00',
      endTime: '20:00:00',
      isAvailable: idx !== 0,
    }))
  );

  const [showAddSvc, setShowAddSvc] = useState(false);
  const [svcCatId, setSvcCatId] = useState('');
  const [svcTitle, setSvcTitle] = useState('');
  const [svcPricingType, setSvcPricingType] = useState<PricingType>('fixed');
  const [svcFixedRs, setSvcFixedRs] = useState('349');
  const [svcVisitRs, setSvcVisitRs] = useState('149');
  const [savingSvc, setSavingSvc] = useState(false);
  const [savingAvail, setSavingAvail] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docNumber, setDocNumber] = useState('');

  const fetcher = useCallback(async () => {
    const [cats, svcs, avails, docs] = await Promise.all([
      fetchServiceCategories(),
      fetchMyWorkerServices(),
      fetchMyWorkerAvailability(),
      fetchMyWorkerDocuments(),
    ]);
    return { cats, svcs, avails, docs };
  }, []);

  const { data, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const categories = data?.cats ?? [];
  const services = data?.svcs ?? [];
  const documents = data?.docs ?? [];

  useEffect(() => {
    if (!data) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (data.cats[0] && !svcCatId) {
        setSvcCatId(data.cats[0].id);
      }
      if (data.avails.length > 0) {
        setAvailability(
          DAYS.map((_, idx) => {
            const found = data.avails.find((a: WorkerAvailabilityRow) => a.day_of_week === idx);
            return found
              ? {
                  dayOfWeek: idx,
                  startTime: found.start_time,
                  endTime: found.end_time,
                  isAvailable: found.is_available,
                }
              : {
                  dayOfWeek: idx,
                  startTime: '08:00:00',
                  endTime: '20:00:00',
                  isAvailable: idx !== 0,
                };
          })
        );
      }
    });
    return () => {
      active = false;
    };
  }, [data, svcCatId]);

  const handleSaveService = async () => {
    if (!svcCatId || svcTitle.trim().length < 2) {
      showToast('Select a category and enter a service title', 'error');
      return;
    }
    setSavingSvc(true);
    try {
      await upsertWorkerService({
        categoryId: svcCatId,
        title: svcTitle,
        description: '',
        pricingType: svcPricingType,
        fixedPricePaise: svcPricingType === 'fixed' ? rupeesToPaise(svcFixedRs) : null,
        visitFeePaise: rupeesToPaise(svcVisitRs || '0'),
        minEstimatePaise: svcPricingType === 'quotation' ? rupeesToPaise(svcVisitRs || '199') : null,
      });
      setShowAddSvc(false);
      setSvcTitle('');
      showToast('Service pricing saved', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save service', 'error');
    } finally {
      setSavingSvc(false);
    }
  };

  const handleSaveAvailability = async () => {
    setSavingAvail(true);
    try {
      await saveWorkerAvailability(availability);
      showToast('Working schedule updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save schedule', 'error');
    } finally {
      setSavingAvail(false);
    }
  };

  const handlePickDocument = async (docType: WorkerDocumentRow['doc_type']) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Photo library permission is needed to upload verification documents', 'warning');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;

    setUploadingDoc(true);
    try {
      await uploadWorkerDocument({
        docType,
        documentNumber: docNumber,
        localUri: result.assets[0].uri,
      });
      setDocNumber('');
      showToast('Document uploaded securely for admin review', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  return (
    <Screen keyboardAware refreshing={refreshing} onRefresh={() => reload(true)}>
      <AppText variant="h1">Worker Profile & Settings</AppText>

      <Card variant="tinted" style={styles.sectionCard}>
        <AppText variant="h3">{userContext?.workerProfile?.display_name}</AppText>
        <AppText variant="caption" color={Colors.textSecondary}>
          {userContext?.workerProfile?.working_locality},{' '}
          {userContext?.workerProfile?.working_city} • Radius{' '}
          {userContext?.workerProfile?.service_radius_km ?? 10} km
        </AppText>
        <View style={styles.btnRow}>
          <Button
            title="Edit Profile Details"
            variant="outline"
            compact
            onPress={() => router.push('/worker-onboarding')}
            style={{ flex: 1 }}
          />
          <Button
            title="Customer Mode"
            compact
            onPress={async () => {
              await switchAppMode('customer');
              router.replace('/(customer)');
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Card>

      {/* Services & Pricing Configuration */}
      <Card style={styles.sectionCard}>
        <View style={styles.rowBetween}>
          <AppText variant="h3">Services & Pricing</AppText>
          <Button
            title={showAddSvc ? 'Cancel' : '+ Add Service'}
            variant="outline"
            compact
            onPress={() => setShowAddSvc((v) => !v)}
          />
        </View>

        {showAddSvc ? (
          <View style={styles.subForm}>
            <AppText variant="label" color={Colors.textSecondary}>
              CATEGORY
            </AppText>
            <View style={styles.chipsWrap}>
              {categories.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setSvcCatId(c.id)}
                  style={[styles.chip, svcCatId === c.id && styles.chipActive]}
                >
                  <AppText variant="caption" color={svcCatId === c.id ? '#FFFFFF' : Colors.text}>
                    {c.name}
                  </AppText>
                </Pressable>
              ))}
            </View>
            <Input
              label="Service Title"
              placeholder="e.g. Concealed Pipe Leak Repair"
              value={svcTitle}
              onChangeText={setSvcTitle}
            />
            <View style={styles.btnRow}>
              {(['fixed', 'quotation'] as const).map((pt) => (
                <Pressable
                  key={pt}
                  onPress={() => setSvcPricingType(pt)}
                  style={[styles.modePill, svcPricingType === pt && styles.modePillActive]}
                >
                  <AppText
                    variant="caption"
                    color={svcPricingType === pt ? '#FFFFFF' : Colors.text}
                  >
                    {pt === 'fixed' ? 'Fixed Price' : 'Quotation Based'}
                  </AppText>
                </Pressable>
              ))}
            </View>
            {svcPricingType === 'fixed' ? (
              <Input
                label="Fixed Price (₹)"
                value={svcFixedRs}
                onChangeText={setSvcFixedRs}
                keyboardType="numeric"
              />
            ) : (
              <Input
                label="Inspection / Visit Fee (₹)"
                value={svcVisitRs}
                onChangeText={setSvcVisitRs}
                keyboardType="numeric"
              />
            )}
            <Button title="Save Service" onPress={handleSaveService} loading={savingSvc} />
          </View>
        ) : null}

        {services.map((s) => (
          <View key={s.id} style={styles.svcItem}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="bodyMedium">{s.title}</AppText>
              <AppText variant="caption" color={Colors.textSecondary}>
                {s.pricing_type === 'fixed'
                  ? `Fixed: ${formatInrFromPaise(s.fixed_price_paise ?? 0)}`
                  : `Quote based • Visit fee ${formatInrFromPaise(s.visit_fee_paise)}`}
              </AppText>
            </View>
            <View style={styles.svcActions}>
              <Switch
                value={s.is_active}
                onValueChange={(val) =>
                  toggleWorkerServiceActive(s.id, val).then(() => reload(false))
                }
                trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
                thumbColor={s.is_active ? Colors.primary : '#FFFFFF'}
              />
              <Pressable
                onPress={() =>
                  deleteWorkerService(s.id)
                    .then(() => {
                      showToast('Service removed', 'info');
                      reload(false);
                    })
                    .catch((e) => showToast(e.message, 'error'))
                }
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={18} color={Colors.error} />
              </Pressable>
            </View>
          </View>
        ))}
      </Card>

      {/* Weekly Working Hours */}
      <Card style={styles.sectionCard}>
        <AppText variant="h3">Working Days (8:00 AM – 8:00 PM)</AppText>
        {availability.map((slot, idx) => (
          <View key={DAYS[slot.dayOfWeek]} style={styles.dayRow}>
            <AppText variant="bodyMedium">{DAYS[slot.dayOfWeek]}</AppText>
            <Switch
              value={slot.isAvailable}
              onValueChange={(val) => {
                const next = [...availability];
                next[idx] = { ...next[idx], isAvailable: val };
                setAvailability(next);
              }}
              trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
              thumbColor={slot.isAvailable ? Colors.primary : '#FFFFFF'}
            />
          </View>
        ))}
        <Button
          title="Save Working Hours"
          variant="outline"
          onPress={handleSaveAvailability}
          loading={savingAvail}
        />
      </Card>

      {/* Private Supporting Documents */}
      <Card style={styles.sectionCard}>
        <AppText variant="h3">Verification Documents (Private)</AppText>
        <AppText variant="caption" color={Colors.textSecondary}>
          Documents are stored in a private encrypted bucket accessible only to you and authorized Workdo admins.
        </AppText>
        <Input
          label="ID / Certificate Number (Masked automatically)"
          placeholder="Last 4 digits stored only"
          value={docNumber}
          onChangeText={setDocNumber}
        />
        <View style={styles.btnRow}>
          <Button
            title="Upload Govt ID"
            variant="outline"
            compact
            loading={uploadingDoc}
            onPress={() => handlePickDocument('government_id')}
            style={{ flex: 1 }}
          />
          <Button
            title="Upload Certificate"
            variant="outline"
            compact
            loading={uploadingDoc}
            onPress={() => handlePickDocument('trade_certificate')}
            style={{ flex: 1 }}
          />
        </View>

        {documents.map((doc) => (
          <View key={doc.id} style={styles.svcItem}>
            <View>
              <AppText variant="bodyMedium">
                {doc.doc_type.replace('_', ' ').toUpperCase()}
              </AppText>
              <AppText variant="caption" color={Colors.textSecondary}>
                {doc.document_number_masked ?? 'Uploaded'}
              </AppText>
            </View>
            <StatusBadge
              label={doc.status.toUpperCase()}
              tone={
                doc.status === 'approved'
                  ? 'success'
                  : doc.status === 'rejected'
                  ? 'error'
                  : 'warning'
              }
            />
          </View>
        ))}
      </Card>

      <Card style={styles.sectionCard}>
        <View style={styles.dayRow}>
          <AppText variant="bodyMedium">Haptic Feedback</AppText>
          <Switch
            value={hapticsEnabled}
            onValueChange={setHapticsEnabled}
            trackColor={{ false: Colors.borderStrong, true: Colors.primaryBorder }}
            thumbColor={hapticsEnabled ? Colors.primary : '#FFFFFF'}
          />
        </View>
      </Card>

      <Button
        title="Log Out"
        variant="outline"
        onPress={signOut}
        leftIcon={<Ionicons name="log-out-outline" size={18} color={Colors.primary} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionCard: { gap: Spacing.md },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
  subForm: {
    gap: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: { backgroundColor: Colors.primary },
  modePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
  },
  modePillActive: { backgroundColor: Colors.primary },
  svcItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: Spacing.sm,
  },
  svcActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  dayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
});
