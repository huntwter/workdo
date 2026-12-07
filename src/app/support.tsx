import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { AppText } from '@/components/ui/Typography';
import { formatIstDateTime } from '@/domain/i18n';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { createSupportTicket, fetchSupportTickets } from '@/services/marketplace';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { SupportTicketRow } from '@/types/database';

export default function SupportScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();
  const [category, setCategory] = useState<SupportTicketRow['category']>('booking');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetcher = useCallback(() => fetchSupportTickets(), []);
  const { data: ticketsData, refreshing, reload } = useAsyncResource(fetcher, isConfigured);
  const tickets = ticketsData ?? [];

  const handleSubmit = async () => {
    if (subject.trim().length < 3 || description.trim().length < 10) {
      showToast('Enter a subject and at least 10 characters explaining the issue', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await createSupportTicket({ category, subject, description });
      setSubject('');
      setDescription('');
      showToast('Support ticket submitted', 'success');
      await reload(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit ticket', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen keyboardAware refreshing={refreshing} onRefresh={() => reload(true)}>
      <AppText variant="h1">Help & Support</AppText>

      <Card style={styles.card}>
        <AppText variant="h3">Create a Support Ticket</AppText>
        <View style={styles.chipsWrap}>
          {(['booking', 'payment', 'account', 'safety', 'other'] as const).map((cat) => (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[styles.chip, category === cat && styles.chipActive]}
            >
              <AppText variant="caption" color={category === cat ? '#FFFFFF' : Colors.text}>
                {cat.toUpperCase()}
              </AppText>
            </Pressable>
          ))}
        </View>
        <Input label="Subject" value={subject} onChangeText={setSubject} />
        <Input
          label="Description"
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="Describe how our team can help..."
        />
        <Button title="Submit Ticket" onPress={handleSubmit} loading={submitting} />
      </Card>

      <AppText variant="h2">Your Tickets ({tickets.length})</AppText>
      {tickets.length === 0 ? (
        <EmptyState
          icon="help-circle-outline"
          title="No support tickets"
          description="Raise a ticket above if you need assistance with a booking or payout."
        />
      ) : (
        <View style={styles.stack}>
          {tickets.map((tkt) => (
            <Card key={tkt.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <AppText variant="h3" style={{ flex: 1 }}>
                  {tkt.subject}
                </AppText>
                <StatusBadge
                  label={tkt.status.toUpperCase()}
                  tone={tkt.status === 'resolved' ? 'success' : 'info'}
                />
              </View>
              <AppText variant="body" color={Colors.textSecondary}>
                {tkt.description}
              </AppText>
              <AppText variant="caption" color={Colors.textMuted}>
                {formatIstDateTime(tkt.created_at)}
              </AppText>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md },
  stack: { gap: Spacing.md },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: { backgroundColor: Colors.primary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
});
