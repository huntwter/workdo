import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import type { BookingMessageRow } from '@/types/database';

export async function fetchBookingMessages(bookingId: string): Promise<BookingMessageRow[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('booking_messages')
    .select('*')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as BookingMessageRow[];
}

export async function sendBookingMessage(
  bookingId: string,
  body: string
): Promise<BookingMessageRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Authentication required');

  const clean = body.trim();
  if (!clean) throw new Error('Message cannot be empty');

  const { data, error } = await supabase
    .from('booking_messages')
    .insert({
      booking_id: bookingId,
      sender_id: user.id,
      message_type: 'text',
      body: clean,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as BookingMessageRow;
}

export function subscribeToBookingRealtime(
  bookingId: string,
  handlers: {
    onBookingUpdate?: () => void;
    onNewMessage?: (msg: BookingMessageRow) => void;
  }
): () => void {
  const channel = supabase
    .channel(`booking-live-${bookingId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'bookings',
        filter: `id=eq.${bookingId}`,
      },
      () => handlers.onBookingUpdate?.()
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'worker_quotes',
        filter: `booking_id=eq.${bookingId}`,
      },
      () => handlers.onBookingUpdate?.()
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'booking_events',
        filter: `booking_id=eq.${bookingId}`,
      },
      () => handlers.onBookingUpdate?.()
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'booking_messages',
        filter: `booking_id=eq.${bookingId}`,
      },
      (payload) => {
        if (payload.new) {
          handlers.onNewMessage?.(payload.new as BookingMessageRow);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Scoped user-level Realtime listener for live bookings, quotes, requests, and notifications.
 */
export function subscribeToUserMarketplaceRealtime(
  userId: string,
  onEvent: () => void
): () => void {
  const channel = supabase
    .channel(`user-marketplace-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'bookings' },
      () => onEvent()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'worker_quotes' },
      () => onEvent()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'service_requests' },
      () => onEvent()
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
