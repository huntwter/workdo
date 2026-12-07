import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { DEFAULT_CITY_COORDS } from '@/domain/location';
import { isValidIndianPinCode, workerOnboardingSchema } from '@/domain/validation';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { fetchServiceCategories } from '@/services/marketplace';
import {
  applyForWorkerProfile,
  uploadWorkerDocument,
  upsertWorkerService,
} from '@/services/worker';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { ServiceCategoryRow } from '@/types/database';

const LANGUAGES = ['English', 'Hindi', 'Kannada', 'Marathi', 'Tamil', 'Telugu', 'Bengali'];

export default function WorkerOnboardingScreen() {
  const router = useRouter();
  const { userContext, isConfigured, refreshUserContext, switchAppMode } = useAuth();
  const { showToast } = useToast();

  const existing = userContext?.workerProfile;
  const [categories, setCategories] = useState<ServiceCategoryRow[]>([]);
  const [selectedCatId, setSelectedCatId] = useState('');

  const [displayName, setDisplayName] = useState(
    existing?.display_name ?? userContext?.profile.full_name ?? ''
  );
  const [bio, setBio] = useState(existing?.bio ?? '');
  const [experienceYears, setExperienceYears] = useState(
    String(existing?.experience_years ?? 2)
  );
  const [skillsInput, setSkillsInput] = useState(existing?.skills.join(', ') ?? '');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(
    existing?.languages ?? ['English', 'Hindi']
  );
  const [workingLocality, setWorkingLocality] = useState(existing?.working_locality ?? '');
  const [workingCity, setWorkingCity] = useState(existing?.working_city ?? 'Bengaluru');
  const [workingState, setWorkingState] = useState(existing?.working_state ?? 'Karnataka');
  const [workingPin, setWorkingPin] = useState(existing?.working_pin_code ?? '560038');
  const [radiusKm, setRadiusKm] = useState(String(existing?.service_radius_km ?? 10));
  const [docUri, setDocUri] = useState<string | null>(null);
  const [docNumber, setDocNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isConfigured) return;
    let active = true;
    fetchServiceCategories()
      .then((cats) => {
        if (!active) return;
        setCategories(cats);
        if (cats[0]) setSelectedCatId(cats[0].id);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isConfigured]);

  const toggleLanguage = (lang: string) => {
    setSelectedLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang]
    );
  };

  const handlePickDoc = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Gallery permission is needed to attach ID proof', 'warning');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setDocUri(res.assets[0].uri);
    }
  };

  const handleSubmit = async () => {
    const skills = skillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = workerOnboardingSchema.safeParse({
      display_name: displayName,
      bio,
      experience_years: Number(experienceYears),
      skills: skills.length > 0 ? skills : ['General Service'],
      languages: selectedLanguages,
      working_locality: workingLocality,
      working_city: workingCity,
      working_state: workingState,
      working_pin_code: workingPin,
      service_radius_km: Number(radiusKm),
    });

    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message ?? 'Check form fields', 'error');
      return;
    }
    if (!isValidIndianPinCode(workingPin)) {
      showToast('Enter a valid 6-digit Indian PIN code', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const cityMeta = DEFAULT_CITY_COORDS[workingCity.trim()];
      await applyForWorkerProfile({
        displayName: parsed.data.display_name,
        bio: parsed.data.bio,
        experienceYears: parsed.data.experience_years,
        skills: parsed.data.skills,
        languages: parsed.data.languages,
        workingLocality: parsed.data.working_locality,
        workingCity: parsed.data.working_city,
        workingState: parsed.data.working_state,
        workingPinCode: parsed.data.working_pin_code,
        approxLat: cityMeta?.coords.latitude ?? null,
        approxLng: cityMeta?.coords.longitude ?? null,
        serviceRadiusKm: parsed.data.service_radius_km,
      });

      if (selectedCatId && !existing) {
        const cat = categories.find((c) => c.id === selectedCatId);
        if (cat) {
          await upsertWorkerService({
            categoryId: cat.id,
            title: `${cat.name} Standard Service`,
            description: parsed.data.bio,
            pricingType: cat.default_pricing_type,
            fixedPricePaise:
              cat.default_pricing_type === 'fixed' ? cat.starting_price_paise : null,
            visitFeePaise: cat.base_visit_fee_paise,
            minEstimatePaise: cat.starting_price_paise,
          });
        }
      }

      if (docUri) {
        await uploadWorkerDocument({
          docType: 'government_id',
          documentNumber: docNumber,
          localUri: docUri,
        });
      }

      await refreshUserContext();
      await switchAppMode('worker');
      showToast('Worker application submitted for admin verification!', 'success');
      router.replace('/(worker)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save worker profile', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen keyboardAware>
      <AppText variant="h1">Become a Workdo Pro</AppText>
      <AppText variant="body" color={Colors.textSecondary}>
        Create your professional profile. Your exact home address is never shown publicly; only your working area and service radius are shared.
      </AppText>

      <Card style={styles.card}>
        <Input label="Full Professional Name" value={displayName} onChangeText={setDisplayName} />
        <Input
          label="About Your Work & Experience"
          value={bio}
          onChangeText={setBio}
          multiline
          placeholder="Mention years of work, tools, and specialties..."
        />
        <Input
          label="Years of Experience"
          value={experienceYears}
          onChangeText={setExperienceYears}
          keyboardType="number-pad"
        />

        {!existing && categories.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="label" color={Colors.textSecondary}>
              PRIMARY SERVICE CATEGORY
            </AppText>
            <View style={styles.chipsWrap}>
              {categories.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setSelectedCatId(c.id)}
                  style={[styles.chip, selectedCatId === c.id && styles.chipActive]}
                >
                  <AppText
                    variant="caption"
                    color={selectedCatId === c.id ? '#FFFFFF' : Colors.text}
                  >
                    {c.name}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <Input
          label="Skills (comma-separated)"
          value={skillsInput}
          onChangeText={setSkillsInput}
          placeholder="Pipe Fitting, Tap Repair, Geyser Installation"
        />

        <View style={styles.section}>
          <AppText variant="label" color={Colors.textSecondary}>
            LANGUAGES SPOKEN
          </AppText>
          <View style={styles.chipsWrap}>
            {LANGUAGES.map((l) => {
              const active = selectedLanguages.includes(l);
              return (
                <Pressable
                  key={l}
                  onPress={() => toggleLanguage(l)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <AppText variant="caption" color={active ? '#FFFFFF' : Colors.text}>
                    {l}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Input
          label="Working Locality / Hub"
          value={workingLocality}
          onChangeText={setWorkingLocality}
          placeholder="e.g. Indiranagar"
        />
        <Input label="Working City" value={workingCity} onChangeText={setWorkingCity} />
        <Input label="State" value={workingState} onChangeText={setWorkingState} />
        <Input
          label="Working Area 6-Digit PIN Code"
          value={workingPin}
          onChangeText={setWorkingPin}
          keyboardType="number-pad"
          maxLength={6}
        />
        <Input
          label="Service Radius (km)"
          value={radiusKm}
          onChangeText={setRadiusKm}
          keyboardType="number-pad"
        />

        <View style={styles.section}>
          <AppText variant="label" color={Colors.textSecondary}>
            SUPPORTING KYC DOCUMENT (OPTIONAL NOW, REQUIRED FOR APPROVAL)
          </AppText>
          <Input
            label="ID Reference Number (Masked automatically)"
            value={docNumber}
            onChangeText={setDocNumber}
            placeholder="Last 4 digits retained"
          />
          <Button
            title={docUri ? 'ID Image Attached ✓ (Change)' : 'Attach Government ID Photo'}
            variant="outline"
            compact
            onPress={handlePickDoc}
          />
        </View>

        <Button
          title={existing ? 'Save Worker Profile' : 'Submit for Verification'}
          onPress={handleSubmit}
          loading={submitting}
          haptic="success"
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md },
  section: { gap: Spacing.xs },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: { backgroundColor: Colors.primary },
});

