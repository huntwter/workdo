import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { LocationProvider } from '@/providers/LocationProvider';
import { PreferencesProvider } from '@/providers/PreferencesProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { Colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { session, loading, activeMode, isAdmin, userContext } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [loading]);

  useEffect(() => {
    if (loading) return;

    const segList = segments as string[];
    const topSegment = segList[0];
    const inAuthGroup = topSegment === '(auth)';
    const inCustomerGroup = topSegment === '(customer)';
    const inWorkerGroup = topSegment === '(worker)';
    const inAdminGroup = topSegment === '(admin)';

    if (!session) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    // Require profile name setup before entering marketplace tabs
    if (
      userContext &&
      (!userContext.profile.full_name || userContext.profile.full_name === 'Workdo User') &&
      segList[1] !== 'profile-setup'
    ) {
      router.replace('/(auth)/profile-setup');
      return;
    }

    // Enforce strict role-tree boundaries
    if (inAdminGroup && !isAdmin) {
      router.replace('/(customer)');
      return;
    }

    if (inAuthGroup || !topSegment) {
      if (activeMode === 'admin' && isAdmin) {
        router.replace('/(admin)');
      } else if (activeMode === 'worker' && userContext?.roles.includes('worker')) {
        router.replace('/(worker)');
      } else {
        router.replace('/(customer)');
      }
      return;
    }

    if (activeMode === 'customer' && (inWorkerGroup || inAdminGroup)) {
      router.replace('/(customer)');
    } else if (activeMode === 'worker' && (inCustomerGroup || inAdminGroup)) {
      router.replace('/(worker)');
    } else if (activeMode === 'admin' && isAdmin && (inCustomerGroup || inWorkerGroup)) {
      router.replace('/(admin)');
    }
  }, [activeMode, isAdmin, loading, router, segments, session, userContext]);

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: Colors.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(customer)" />
      <Stack.Screen name="(worker)" />
      <Stack.Screen name="(admin)" />
      <Stack.Screen name="worker/[id]" options={{ headerShown: true, title: 'Professional Profile' }} />
      <Stack.Screen name="booking/create" options={{ headerShown: true, title: 'Book a Service' }} />
      <Stack.Screen name="booking/[id]" options={{ headerShown: true, title: 'Booking Details' }} />
      <Stack.Screen name="booking/[id]/chat" options={{ headerShown: true, title: 'Booking Chat' }} />
      <Stack.Screen name="worker-onboarding" options={{ headerShown: true, title: 'Become a Worker' }} />
      <Stack.Screen name="addresses" options={{ headerShown: true, title: 'Saved Addresses' }} />
      <Stack.Screen name="payments" options={{ headerShown: true, title: 'Payment History' }} />
      <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications' }} />
      <Stack.Screen name="support" options={{ headerShown: true, title: 'Help & Support' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        <ToastProvider>
          <AuthProvider>
            <LocationProvider>
              <StatusBar style="dark" />
              <RootNavigator />
            </LocationProvider>
          </AuthProvider>
        </ToastProvider>
      </PreferencesProvider>
    </SafeAreaProvider>
  );
}
