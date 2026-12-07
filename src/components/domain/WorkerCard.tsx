import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { formatDistanceLabel } from '@/domain/location';
import { formatInrFromPaise } from '@/domain/pricing';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { MatchedWorkerSummary } from '@/types/database';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { AppText } from '../ui/Typography';

interface WorkerCardProps {
  worker: MatchedWorkerSummary;
  onPressProfile: () => void;
  onPressBook?: () => void;
}

export const WorkerCard = React.memo(function WorkerCard({
  worker,
  onPressProfile,
  onPressBook,
}: WorkerCardProps) {
  const isVerified = worker.verification_status === 'approved';
  const initials = worker.display_name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <Card onPress={onPressProfile} style={styles.card}>
      <View style={styles.topRow}>
        <View>
          {worker.avatar_url ? (
            <Image source={{ uri: worker.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <AppText variant="h3" color={Colors.primary}>
                {initials || 'W'}
              </AppText>
            </View>
          )}
          {worker.is_online ? <View style={styles.onlineIndicator} /> : null}
        </View>

        <View style={styles.info}>
          <View style={styles.nameRow}>
            <AppText variant="h3" numberOfLines={1} style={styles.name}>
              {worker.display_name}
            </AppText>
            {isVerified ? (
              <View style={styles.verifiedPill}>
                <Ionicons name="shield-checkmark" size={13} color={Colors.primary} />
                <AppText variant="label" color={Colors.primary}>
                  Verified
                </AppText>
              </View>
            ) : null}
          </View>

          <AppText variant="caption" color={Colors.textSecondary} numberOfLines={1}>
            {worker.experience_years} yrs exp • {worker.working_locality || worker.working_city} •{' '}
            {formatDistanceLabel(worker.distance_km)}
          </AppText>

          <View style={styles.statsRow}>
            <View style={styles.ratingBox}>
              <Ionicons name="star" size={13} color={Colors.accent} />
              <AppText variant="caption" color={Colors.text}>
                {worker.total_reviews > 0
                  ? `${Number(worker.avg_rating).toFixed(1)} (${worker.total_reviews})`
                  : 'New'}
              </AppText>
            </View>
            <View style={styles.dot} />
            <AppText variant="caption" color={worker.is_online ? Colors.success : Colors.textMuted}>
              {worker.is_online ? 'Available now' : 'Scheduled slots'}
            </AppText>
          </View>
        </View>
      </View>

      {worker.skills.length > 0 ? (
        <View style={styles.skillsRow}>
          {worker.skills.slice(0, 3).map((skill) => (
            <View key={skill} style={styles.skillChip}>
              <AppText variant="caption" color={Colors.textSecondary}>
                {skill}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.bottomRow}>
        <View>
          <AppText variant="caption" color={Colors.textMuted}>
            {worker.pricing_type === 'fixed' ? 'Fixed starts at' : 'Visit / estimate'}
          </AppText>
          <AppText variant="h3" color={Colors.text}>
            {worker.starting_price_paise
              ? formatInrFromPaise(worker.starting_price_paise)
              : 'Quote on inspection'}
          </AppText>
        </View>

        {onPressBook ? (
          <Button title="Book Now" onPress={onPressBook} compact haptic="selection" />
        ) : (
          <Button title="View Profile" variant="outline" onPress={onPressProfile} compact />
        )}
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    alignItems: 'center',
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.surfaceMuted,
  },
  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineIndicator: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: Colors.success,
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  name: {
    flexShrink: 1,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.pill,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: Colors.textMuted,
  },
  skillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  skillChip: {
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
