import { normalizeIndianPhone } from '@/domain/validation';
import { assertSupabaseConfigured, invokeEdgeFunction, supabase } from '@/lib/supabase';
import type {
  UserProfileRow,
  UserRole,
  UserRow,
  WorkerProfileRow,
} from '@/types/database';

export interface SessionUserContext {
  user: UserRow;
  profile: UserProfileRow;
  roles: UserRole[];
  workerProfile: WorkerProfileRow | null;
}

export async function sendPhoneOtp(rawPhone: string): Promise<{ normalizedPhone: string }> {
  assertSupabaseConfigured();
  const normalizedPhone = normalizeIndianPhone(rawPhone);
  if (!normalizedPhone) {
    throw new Error('Enter a valid 10-digit Indian mobile number (+91)');
  }

  const { error } = await supabase.auth.signInWithOtp({
    phone: normalizedPhone,
  });

  if (error) {
    throw new Error(error.message);
  }

  return { normalizedPhone };
}

export async function verifyPhoneOtp(rawPhone: string, otpCode: string) {
  assertSupabaseConfigured();
  const normalizedPhone = normalizeIndianPhone(rawPhone);
  if (!normalizedPhone) {
    throw new Error('Invalid mobile number');
  }
  const token = otpCode.trim();
  if (!/^\d{4,6}$/.test(token)) {
    throw new Error('Enter the 6-digit OTP sent to your mobile number');
  }

  const { data, error } = await supabase.auth.verifyOtp({
    phone: normalizedPhone,
    token,
    type: 'sms',
  });

  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function signInWithPassword(emailOrPhone: string, password: string) {
  assertSupabaseConfigured();
  const trimmed = emailOrPhone.trim();
  const normalizedPhone = normalizeIndianPhone(trimmed);
  const credentials = normalizedPhone
    ? { phone: normalizedPhone, password }
    : { email: trimmed, password };

  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function fetchSessionContext(userId: string): Promise<SessionUserContext> {
  assertSupabaseConfigured();

  const [userRes, profileRes, rolesRes, workerRes] = await Promise.all([
    supabase.from('users').select('*').eq('id', userId).single(),
    supabase.from('user_profiles').select('*').eq('user_id', userId).single(),
    supabase.from('user_roles').select('role').eq('user_id', userId),
    supabase.from('worker_profiles').select('*').eq('user_id', userId).maybeSingle(),
  ]);

  if (userRes.error) throw new Error(userRes.error.message);
  if (profileRes.error) throw new Error(profileRes.error.message);
  if (rolesRes.error) throw new Error(rolesRes.error.message);

  const roles = (rolesRes.data ?? []).map((r) => r.role as UserRole);
  if (roles.length === 0) {
    roles.push('customer');
  }

  return {
    user: userRes.data as UserRow,
    profile: profileRes.data as UserProfileRow,
    roles,
    workerProfile: (workerRes.data as WorkerProfileRow | null) ?? null,
  };
}

export async function updateUserProfile(updates: {
  full_name?: string;
  email?: string | null;
  avatar_url?: string | null;
  preferred_language?: 'en' | 'hi';
}): Promise<UserProfileRow> {
  assertSupabaseConfigured();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const { data, error } = await supabase
    .from('user_profiles')
    .update(updates)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as UserProfileRow;
}

export async function switchRoleMode(roleMode: 'customer' | 'worker'): Promise<UserProfileRow> {
  const res = await invokeEdgeFunction<{ profile: UserProfileRow }>('auth-account-action', {
    action: 'switch_role_mode',
    roleMode,
  });
  return res.profile;
}

export async function requestAccountDeletion(reason: string): Promise<{
  status: string;
  deletion_requested_at: string;
}> {
  return invokeEdgeFunction('auth-account-action', {
    action: 'request_account_deletion',
    reason,
  });
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

