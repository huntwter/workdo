import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { formatIstDateTime } from '@/domain/i18n';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import {
  fetchBookingMessages,
  sendBookingMessage,
  subscribeToBookingRealtime,
} from '@/services/chat';
import { Colors, Radius, Spacing } from '@/theme/tokens';
import type { BookingMessageRow } from '@/types/database';

export default function BookingChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { showToast } = useToast();

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<BookingMessageRow>>(null);

  const fetcher = useCallback(async () => {
    if (!id) return [];
    return fetchBookingMessages(id);
  }, [id]);

  const { data: fetchedMessages, setData } = useAsyncResource(fetcher, Boolean(id));
  const messages = fetchedMessages ?? [];

  useEffect(() => {
    if (!id) return;
    return subscribeToBookingRealtime(id, {
      onNewMessage: (msg) => {
        setData((prev) => {
          const list = prev ?? [];
          return list.some((m) => m.id === msg.id) ? list : [...list, msg];
        });
      },
    });
  }, [id, setData]);

  const handleSend = async () => {
    if (!id || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);
    try {
      const created = await sendBookingMessage(id, text);
      setData((prev) => {
        const list = prev ?? [];
        return list.some((m) => m.id === created.id) ? list : [...list, created];
      });
    } catch (err) {
      setDraft(text);
      showToast(err instanceof Error ? err.message : 'Unable to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen scrollable={false} keyboardAware edges={['bottom']}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => {
          if (item.message_type === 'system') {
            return (
              <View style={styles.systemBubble}>
                <AppText variant="caption" color={Colors.textSecondary} style={{ textAlign: 'center' }}>
                  {item.body}
                </AppText>
              </View>
            );
          }

          const isMe = item.sender_id === session?.user?.id;
          return (
            <View style={[styles.bubble, isMe ? styles.myBubble : styles.theirBubble]}>
              <AppText variant="body" color={isMe ? '#FFFFFF' : Colors.text}>
                {item.body}
              </AppText>
              <AppText
                variant="caption"
                color={isMe ? 'rgba(255,255,255,0.75)' : Colors.textMuted}
                style={{ fontSize: 11 }}
              >
                {formatIstDateTime(item.created_at)}
              </AppText>
            </View>
          );
        }}
      />

      <View style={styles.composer}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Message booking participant..."
          placeholderTextColor={Colors.textMuted}
          style={styles.input}
          multiline
        />
        <Pressable
          onPress={handleSend}
          disabled={!draft.trim() || sending}
          style={[styles.sendBtn, (!draft.trim() || sending) && { opacity: 0.45 }]}
          accessibilityLabel="Send message"
        >
          <Ionicons name="send" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: {
    gap: Spacing.sm,
    paddingBottom: Spacing.lg,
  },
  systemBubble: {
    alignSelf: 'center',
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    marginVertical: 4,
  },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    gap: 3,
  },
  myBubble: {
    alignSelf: 'flex-end',
    backgroundColor: Colors.primary,
    borderBottomRightRadius: 4,
  },
  theirBubble: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderBottomLeftRadius: 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    color: Colors.text,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
