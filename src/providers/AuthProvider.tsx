import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  fetchSessionContext,
  type SessionUserContext,
  signOut as authSignOut,
  switchRoleMode as serviceSwitchRoleMode,
} from '@/services/auth';
import { registerForPushNotificationsAsync } from '@/services/notifications';
import type { UserRole } from '@/types/database';

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  userContext: SessionUserContext | null;
  activeMode: UserRole;
  isAdmin: boolean;
  isWorker: boolean;
  isConfigured: boolean;
  refreshUserContext: () => Promise<void>;
  switchAppMode: (mode: UserRole) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  loading: true,
  userContext: null,
  activeMode: 'customer',
  isAdmin: false,
  isWorker: false,
  isConfigured: isSupabaseConfigured,
  refreshUserContext: async () => {},
  switchAppMode: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [userContext, setUserContext] = useState<SessionUserContext | null>(null);
  const [activeMode, setActiveMode] = useState<UserRole>('customer');
  const [loading, setLoading] = useState(isSupabaseConfigured);

  const loadContext = useCallback(async (uid: string) => {
    try {
      const ctx = await fetchSessionContext(uid);
      setUserContext(ctx);
      const preferred = ctx.profile.active_role_mode;
      if (preferred === 'worker' && ctx.roles.includes('worker')) {
        setActiveMode('worker');
      } else {
        setActiveMode('customer');
      }
      registerForPushNotificationsAsync().catch(() => {});
    } catch {
      setUserContext(null);
    }
  }, []);

  const currentUserId = session?.user?.id;
  const refreshUserContext = useCallback(async () => {
    if (!isSupabaseConfigured || !currentUserId) return;
    await loadContext(currentUserId);
  }, [loadContext, currentUserId]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        if (data.session?.user?.id) {
          await loadContext(data.session.user.id);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user?.id) {
        await loadContext(nextSession.user.id);
      } else {
        setUserContext(null);
        setActiveMode('customer');
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadContext]);

  const isAdmin = Boolean(userContext?.roles.includes('admin'));
  const isWorker = Boolean(userContext?.roles.includes('worker'));

  const switchAppMode = useCallback(
    async (mode: UserRole) => {
      if (mode === 'admin') {
        if (!isAdmin) {
          throw new Error('Administrator privileges are required');
        }
        setActiveMode('admin');
        return;
      }

      if (mode === 'worker' && !isWorker) {
        throw new Error('Complete worker onboarding first');
      }

      if (isSupabaseConfigured) {
        await serviceSwitchRoleMode(mode);
      }
      setActiveMode(mode);
    },
    [isAdmin, isWorker]
  );

  const signOut = useCallback(async () => {
    await authSignOut();
    setSession(null);
    setUserContext(null);
    setActiveMode('customer');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        userContext,
        activeMode,
        isAdmin,
        isWorker,
        isConfigured: isSupabaseConfigured,
        refreshUserContext,
        switchAppMode,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
