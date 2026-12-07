import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { BookingCard } from '@/components/domain/BookingCard';
import { LocationPickerModal } from '@/components/domain/LocationPickerModal';
import { SearchBar } from '@/components/domain/SearchBar';
import { ServiceCard } from '@/components/domain/ServiceCard';
import { WorkerCard } from '@/components/domain/WorkerCard';
import { AnimatedSection } from '@/components/ui/AnimatedSection';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { BOOKING_STATUS_META, isActiveBookingStatus } from '@/domain/bookingStateMachine';
import { t } from '@/domain/i18n';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useUserLocation } from '@/providers/LocationProvider';
import { subscribeToUserMarketplaceRealtime } from '@/services/chat';
import {
  fetchCustomerAddresses,
  fetchCustomerBookings,
  fetchServiceCategories,
  matchNearbyWorkers,
} from '@/services/marketplace';
import { fetchMyNotifications } from '@/services/notifications';
import { Colors, Elevation, Radius, Spacing } from '@/theme/tokens';
import type {
  BookingRow,
  CustomerAddressRow,
  MatchedWorkerSummary,
  ServiceCategoryRow,
} from '@/types/database';

interface HomeDataBundle {
  categories: ServiceCategoryRow[];
  workers: MatchedWorkerSummary[];
  bookings: BookingRow[];
  addresses: CustomerAddressRow[];
  unreadCount: number;
}

export default function CustomerHomeScreen() {
  const router = useRouter();
  const { session, userContext, isConfigured } = useAuth();
  const { selectedLocation, gpsLoading, setSelectedLocation, detectCurrentLocation } =
    useUserLocation();

  const lang = userContext?.profile.preferred_language ?? 'en';
  const [searchQuery, setSearchQuery] = useState('');
  const [locationModalVisible, setLocationModalVisible] = useState(false);

  const fetcher = useCallback(async (): Promise<HomeDataBundle> => {
    const [cats, nearby, myBookings, myAddresses, notifs] = await Promise.all([
      fetchServiceCategories(),
      matchNearbyWorkers({
        city: selectedLocation.city,
        lat: selectedLocation.coordinates?.latitude ?? null,
        lng: selectedLocation.coordinates?.longitude ?? null,
        limit: 6,
      }),
      fetchCustomerBookings(),
      fetchCustomerAddresses(),
      fetchMyNotifications().catch(() => []),
    ]);
    return {
      categories: cats,
      workers: nearby,
      bookings: myBookings,
      addresses: myAddresses,
      unreadCount: notifs.filter((n) => !n.read_at).length,
    };
  }, [selectedLocation.city, selectedLocation.coordinates]);

  const { data, loading, refreshing, error, reload } = useAsyncResource(fetcher, isConfigured);

  useEffect(() => {
    if (isConfigured) {
      reload(false);
    }
  }, [isConfigured, reload, selectedLocation.city, selectedLocation.pinCode]);

  const uid = session?.user?.id;
  useEffect(() => {
    if (!isConfigured || !uid) return;
    return subscribeToUserMarketplaceRealtime(uid, () => {
      reload(false);
    });
  }, [isConfigured, reload, uid]);

  const categories = data?.categories ?? [];
  const workers = data?.workers ?? [];
  const bookings = data?.bookings ?? [];
  const addresses = data?.addresses ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  const activeBookings = bookings.filter((b) => isActiveBookingStatus(b.status));
  const upcomingBookings = bookings.filter((b) => b.status === 'CONFIRMED');
  const recentCompleted = bookings.filter((b) => b.status === 'COMPLETED').slice(0, 3);
  const popularCategories = categories.filter((c) => c.is_popular);

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      {/* Top Bar: Workdo Brand, Location Selector & Notification Bell */}
      <AnimatedSection index={0}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => setLocationModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`Change service location, currently ${selectedLocation.label}`}
            style={({ pressed }) => [
              styles.locationPill,
              Elevation.subtle,
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={styles.brandBadge}>
              <Ionicons name="hammer" size={14} color="#FFFFFF" />
            </View>
            <View style={styles.locationTextWrap}>
              <AppText variant="label" color={Colors.primary}>
                WORKDO • {selectedLocation.pinCode}
              </AppText>
              <View style={styles.locRow}>
                <AppText variant="bodyMedium" numberOfLines={1}>
                  {selectedLocation.label}
                </AppText>
                <Ionicons name="chevron-down" size={16} color={Colors.textSecondary} />
              </View>
            </View>
          </Pressable>

          <Pressable
            onPress={() => router.push('/notifications')}
            style={[styles.bellBtn, Elevation.subtle]}
            accessibilityRole="button"
            accessibilityLabel={`Notifications, ${unreadCount} unread`}
          >
            <Ionicons name="notifications-outline" size={22} color={Colors.text} />
            {unreadCount > 0 ? (
              <View style={styles.badge}>
                <AppText variant="label" color="#FFFFFF" style={styles.badgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        </View>
      </AnimatedSection>

      {/* Hero Heading & Search */}
      <AnimatedSection index={1} style={styles.hero}>
        <AppText variant="display">{t('customerHomeHeading', lang)}</AppText>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t('searchPlaceholder', lang)}
          onSubmit={() =>
            router.push({
              pathname: '/(customer)/explore',
              params: { q: searchQuery.trim() },
            })
          }
        />
        <Button
          title="Quick Request Nearby Pros"
          variant="outline"
          haptic="selection"
          onPress={() => router.push('/booking/create')}
          leftIcon={<Ionicons name="flash-outline" size={18} color={Colors.primary} />}
        />
      </AnimatedSection>

      {error ? <ErrorState message={error} onRetry={() => reload(true)} /> : null}

      {/* Active Booking Live Status Banner */}
      {activeBookings.length > 0 ? (
        <AnimatedSection index={2} style={styles.section}>
          <AppText variant="h2">{t('activeBookingTitle', lang)}</AppText>
          {activeBookings.slice(0, 2).map((b) => (
            <Card
              key={b.id}
              variant="tinted"
              onPress={() => router.push(`/booking/${b.id}`)}
              style={styles.activeBanner}
            >
              <View style={styles.activeRow}>
                <View style={styles.activeInfo}>
                  <StatusBadge
                    label={`${b.booking_number} • ${BOOKING_STATUS_META[b.status].label}`}
                    tone={BOOKING_STATUS_META[b.status].tone}
                    liveDot
                  />
                  <AppText variant="h3" style={{ marginTop: 4 }}>
                    {b.category?.name ?? 'Service'} with {b.worker?.display_name ?? 'Professional'}
                  </AppText>
                  <AppText variant="caption" color={Colors.textSecondary}>
                    {b.scheduled_slot} • {b.public_area_label}
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={22} color={Colors.primary} />
              </View>
            </Card>
          ))}
        </AnimatedSection>
      ) : null}

      {/* Service Categories Grid */}
      <AnimatedSection index={3} style={styles.section}>
        <View style={styles.sectionHeader}>
          <AppText variant="h2">{t('categoriesTitle', lang)}</AppText>
          <Pressable onPress={() => router.push('/(customer)/explore')} hitSlop={8}>
            <AppText variant="bodyMedium" color={Colors.primary}>
              See all
            </AppText>
          </Pressable>
        </View>

        {loading ? (
          <LoadingCardSkeleton />
        ) : categories.length === 0 ? (
          <EmptyState
            icon="grid-outline"
            title="No categories loaded"
            description="Connect your Supabase backend or run migrations to load service categories."
          />
        ) : (
          <View style={styles.grid}>
            {categories.slice(0, 6).map((cat) => (
              <View key={cat.id} style={styles.gridItem}>
                <ServiceCard
                  category={cat}
                  onPress={() =>
                    router.push({
                      pathname: '/booking/create',
                      params: { categoryId: cat.id },
                    })
                  }
                />
              </View>
            ))}
          </View>
        )}
      </AnimatedSection>

      {/* Popular Services Horizontal Strip */}
      {popularCategories.length > 0 ? (
        <AnimatedSection index={4} style={styles.section}>
          <AppText variant="h2">{t('popularTitle', lang)}</AppText>
          <FlatList
            horizontal
            data={popularCategories}
            keyExtractor={(item) => `pop-${item.id}`}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
            renderItem={({ item }) => (
              <ServiceCard
                category={item}
                compact
                onPress={() =>
                  router.push({
                    pathname: '/(customer)/explore',
                    params: { categoryId: item.id },
                  })
                }
              />
            )}
          />
        </AnimatedSection>
      ) : null}

      {/* Nearby Verified Professionals */}
      <AnimatedSection index={5} style={styles.section}>
        <View style={styles.sectionHeader}>
          <AppText variant="h2">{t('nearbyWorkersTitle', lang)}</AppText>
          <Pressable onPress={() => router.push('/(customer)/explore')} hitSlop={8}>
            <AppText variant="bodyMedium" color={Colors.primary}>
              Explore
            </AppText>
          </Pressable>
        </View>

        {loading ? (
          <LoadingCardSkeleton />
        ) : workers.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="No approved professionals nearby yet"
            description={`No verified workers matched in ${selectedLocation.city}. Try changing your area or submitting an open request.`}
            actionLabel="Change Location"
            onAction={() => setLocationModalVisible(true)}
          />
        ) : (
          <View style={styles.stack}>
            {workers.map((w) => (
              <WorkerCard
                key={w.worker_id}
                worker={w}
                onPressProfile={() => router.push(`/worker/${w.worker_id}`)}
                onPressBook={() =>
                  router.push({
                    pathname: '/booking/create',
                    params: { preferredWorkerId: w.worker_id },
                  })
                }
              />
            ))}
          </View>
        )}
      </AnimatedSection>

      {/* Upcoming Bookings Preview */}
      {upcomingBookings.length > 0 ? (
        <AnimatedSection index={6} style={styles.section}>
          <AppText variant="h2">{t('upcomingBookingsTitle', lang)}</AppText>
          <View style={styles.stack}>
            {upcomingBookings.slice(0, 2).map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                perspective="customer"
                onPress={() => router.push(`/booking/${b.id}`)}
              />
            ))}
          </View>
        </AnimatedSection>
      ) : null}

      {/* Recently Booked Services */}
      {recentCompleted.length > 0 ? (
        <AnimatedSection index={6} style={styles.section}>
          <AppText variant="h2">{t('recentlyBookedTitle', lang)}</AppText>
          <View style={styles.stack}>
            {recentCompleted.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                perspective="customer"
                onPress={() => router.push(`/booking/${b.id}`)}
              />
            ))}
          </View>
        </AnimatedSection>
      ) : null}

      <LocationPickerModal
        visible={locationModalVisible}
        onClose={() => setLocationModalVisible(false)}
        savedAddresses={addresses}
        currentLocation={selectedLocation}
        gpsLoading={gpsLoading}
        onUseGps={detectCurrentLocation}
        onSelectLocation={setSelectedLocation}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  locationPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
  },
  brandBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationTextWrap: {
    flex: 1,
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  bellBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
  },
  hero: {
    gap: Spacing.md,
  },
  section: {
    gap: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activeBanner: {
    padding: Spacing.md,
  },
  activeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  activeInfo: {
    flex: 1,
    gap: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  gridItem: {
    width: '48.5%',
  },
  horizontalList: {
    gap: Spacing.sm,
  },
  stack: {
    gap: Spacing.md,
  },
});
