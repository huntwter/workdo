import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingCardSkeleton } from '@/components/ui/LoadingSkeleton';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDate } from '@/domain/i18n';
import { formatInrFromPaise } from '@/domain/pricing';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { fetchWorkerPublicProfile } from '@/services/marketplace';
import { Colors, Radius, Spacing } from '@/theme/tokens';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function WorkerPublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const fetcher = useCallback(async () => {
    if (!id) throw new Error('Missing worker ID');
    return fetchWorkerPublicProfile(id);
  }, [id]);

  const { data, loading, refreshing, error, reload } = useAsyncResource(fetcher, Boolean(id));

  if (loading) {
    return (
      <Screen>
        <LoadingCardSkeleton />
        <LoadingCardSkeleton />
      </Screen>
    );
  }

  if (error || !data?.worker) {
    return (
      <Screen>
        <ErrorState message={error ?? 'Worker profile not found'} onRetry={() => reload(true)} />
      </Screen>
    );
  }

  const { worker, services, availability, reviews } = data;
  const isVerified = worker.verification_status === 'approved';
  const primaryService = services[0];

  return (
    <Screen refreshing={refreshing} onRefresh={() => reload(true)}>
      <Card style={styles.heroCard}>
        <View style={styles.heroTop}>
          {worker.avatar_url ? (
            <Image source={{ uri: worker.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <AppText variant="h1" color={Colors.primary}>
                {worker.display_name[0]?.toUpperCase() ?? 'W'}
              </AppText>
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <AppText variant="h1">{worker.display_name}</AppText>
            <View style={styles.badges}>
              {isVerified ? (
                <StatusBadge label="Verified Professional" tone="success" />
              ) : (
                <StatusBadge
                  label={`Status: ${worker.verification_status.toUpperCase()}`}
                  tone="warning"
                />
              )}
              <StatusBadge
                label={worker.is_online ? 'Online Now' : 'Scheduled'}
                tone={worker.is_online ? 'info' : 'neutral'}
                liveDot={worker.is_online}
              />
            </View>
          </View>
        </View>

        <AppText variant="body" color={Colors.textSecondary}>
          {worker.bio || 'Independent local service professional on Workdo.'}
        </AppText>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <AppText variant="h3">
              {worker.total_reviews > 0
                ? `${Number(worker.avg_rating).toFixed(1)}★`
                : 'New'}
            </AppText>
            <AppText variant="caption" color={Colors.textMuted}>
              {worker.total_reviews} reviews
            </AppText>
          </View>
          <View style={styles.statBox}>
            <AppText variant="h3">{worker.experience_years} yrs</AppText>
            <AppText variant="caption" color={Colors.textMuted}>
              Experience
            </AppText>
          </View>
          <View style={styles.statBox}>
            <AppText variant="h3">{worker.total_completed_jobs}</AppText>
            <AppText variant="caption" color={Colors.textMuted}>
              Jobs done
            </AppText>
          </View>
        </View>

        <View style={styles.metaLine}>
          <Ionicons name="location-outline" size={16} color={Colors.textSecondary} />
          <AppText variant="caption" color={Colors.textSecondary}>
            Serves {worker.working_locality}, {worker.working_city} (within{' '}
            {worker.service_radius_km} km radius)
          </AppText>
        </View>
        <View style={styles.metaLine}>
          <Ionicons name="chatbubble-outline" size={16} color={Colors.textSecondary} />
          <AppText variant="caption" color={Colors.textSecondary}>
            Languages: {worker.languages.join(', ')}
          </AppText>
        </View>

        <Button
          title="Book Now / Request Service"
          haptic="selection"
          onPress={() =>
            router.push({
              pathname: '/booking/create',
              params: {
                preferredWorkerId: worker.user_id,
                categoryId: primaryService?.category_id,
                workerServiceId: primaryService?.id,
              },
            })
          }
        />
      </Card>

      {worker.skills.length > 0 ? (
        <Card style={styles.card}>
          <AppText variant="h3">Skills</AppText>
          <View style={styles.chipsWrap}>
            {worker.skills.map((s) => (
              <View key={s} style={styles.chip}>
                <AppText variant="caption">{s}</AppText>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card style={styles.card}>
        <AppText variant="h3">Services & Pricing</AppText>
        {services.length === 0 ? (
          <AppText variant="caption" color={Colors.textMuted}>
            Quotation-based pricing upon request.
          </AppText>
        ) : (
          services.map((svc) => (
            <View key={svc.id} style={styles.svcRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyMedium">{svc.title}</AppText>
                <AppText variant="caption" color={Colors.textSecondary}>
                  {svc.category?.name} •{' '}
                  {svc.pricing_type === 'fixed'
                    ? `Fixed ${formatInrFromPaise(svc.fixed_price_paise ?? 0)}`
                    : `Visit fee ${formatInrFromPaise(svc.visit_fee_paise)} • Quote after inspection`}
                </AppText>
              </View>
              <Button
                title="Book"
                compact
                variant="outline"
                onPress={() =>
                  router.push({
                    pathname: '/booking/create',
                    params: {
                      preferredWorkerId: worker.user_id,
                      categoryId: svc.category_id,
                      workerServiceId: svc.id,
                    },
                  })
                }
              />
            </View>
          ))
        )}
      </Card>

      {availability.length > 0 ? (
        <Card style={styles.card}>
          <AppText variant="h3">Availability</AppText>
          <View style={styles.availGrid}>
            {availability.map((a) => (
              <View key={a.id} style={styles.availRow}>
                <AppText variant="bodyMedium">{DAY_NAMES[a.day_of_week]}</AppText>
                <AppText variant="caption" color={a.is_available ? Colors.primary : Colors.textMuted}>
                  {a.is_available
                    ? `${a.start_time.slice(0, 5)} – ${a.end_time.slice(0, 5)}`
                    : 'Off'}
                </AppText>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card style={styles.card}>
        <AppText variant="h3">Customer Reviews ({reviews.length})</AppText>
        {reviews.length === 0 ? (
          <EmptyState
            icon="star-outline"
            title="No verified reviews yet"
            description="Only customers with completed bookings can leave a review."
          />
        ) : (
          reviews.map((rev) => (
            <View key={rev.id} style={styles.reviewRow}>
              <View style={styles.reviewTop}>
                <AppText variant="bodyMedium">
                  {rev.customer?.full_name ?? 'Verified Customer'}
                </AppText>
                <AppText variant="label" color={Colors.accent}>
                  {'★'.repeat(rev.rating)}
                </AppText>
              </View>
              {rev.comment ? (
                <AppText variant="body" color={Colors.textSecondary}>
                  {rev.comment}
                </AppText>
              ) : null}
              <AppText variant="caption" color={Colors.textMuted}>
                {formatIstDate(rev.created_at)}
              </AppText>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: { gap: Spacing.md },
  heroTop: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  avatar: { width: 68, height: 68, borderRadius: 34 },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  statBox: { flex: 1, alignItems: 'center', gap: 2 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { gap: Spacing.md },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  svcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  availGrid: { gap: 6 },
  availRow: { flexDirection: 'row', justifyContent: 'space-between' },
  reviewRow: {
    gap: 4,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between' },
});
