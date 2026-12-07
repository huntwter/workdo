import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/Typography';
import { normalizeIndianPhone } from '@/domain/validation';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { sendPhoneOtp, signInWithPassword, verifyPhoneOtp } from '@/services/auth';
import { Colors, Radius, Spacing } from '@/theme/tokens';

export default function LoginScreen() {
  const { isConfigured } = useAuth();
  const { showToast } = useToast();

  const [authMode, setAuthMode] = useState<'otp' | 'password'>('otp');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSendOtp = async () => {
    const normalized = normalizeIndianPhone(phoneInput);
    if (!normalized) {
      showToast('Enter a valid 10-digit Indian mobile number', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await sendPhoneOtp(normalized);
      setOtpSentTo(res.normalizedPhone);
      setResendCooldown(30);
      showToast(`OTP sent to ${res.normalizedPhone}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send OTP', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpSentTo) return;
    setLoading(true);
    try {
      await verifyPhoneOtp(otpSentTo, otpInput);
      showToast('Signed in to Workdo', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'OTP verification failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSignIn = async () => {
    if (!identifier.trim() || !password) {
      showToast('Enter your email/mobile and password', 'error');
      return;
    }
    setLoading(true);
    try {
      await signInWithPassword(identifier, password);
      showToast('Signed in successfully', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboardAware>
      <View style={styles.brandBlock}>
        <View style={styles.logoMark}>
          <Ionicons name="hammer-outline" size={28} color="#FFFFFF" />
        </View>
        <AppText variant="display">Workdo</AppText>
        <AppText variant="body" color={Colors.textSecondary}>
          Find a Worker. Get the Work Done.
        </AppText>
      </View>

      <Card style={styles.card}>
        <View style={styles.modeSwitch}>
          <Pressable
            onPress={() => setAuthMode('otp')}
            style={[styles.modeTab, authMode === 'otp' && styles.modeTabActive]}
          >
            <AppText
              variant="label"
              color={authMode === 'otp' ? '#FFFFFF' : Colors.textSecondary}
            >
              MOBILE OTP
            </AppText>
          </Pressable>
          <Pressable
            onPress={() => setAuthMode('password')}
            style={[styles.modeTab, authMode === 'password' && styles.modeTabActive]}
          >
            <AppText
              variant="label"
              color={authMode === 'password' ? '#FFFFFF' : Colors.textSecondary}
            >
              PASSWORD SIGN-IN
            </AppText>
          </Pressable>
        </View>

        {authMode === 'otp' ? (
          <View style={styles.form}>
            <AppText variant="h2">
              {otpSentTo ? 'Verify mobile number' : 'Sign in with your mobile'}
            </AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              {otpSentTo
                ? `Enter the SMS verification code sent to ${otpSentTo}.`
                : 'Quick and secure OTP verification for Indian mobile numbers.'}
            </AppText>

            <Input
              label="Mobile Number"
              prefix="+91"
              placeholder="98765 43210"
              value={phoneInput}
              onChangeText={(text) => {
                setPhoneInput(text);
                if (otpSentTo) {
                  setOtpSentTo(null);
                  setOtpInput('');
                }
              }}
              keyboardType="phone-pad"
              maxLength={13}
              editable={!loading}
            />

            {otpSentTo ? (
              <>
                <Input
                  label="6-Digit OTP"
                  placeholder="123456"
                  value={otpInput}
                  onChangeText={setOtpInput}
                  keyboardType="number-pad"
                  maxLength={6}
                  editable={!loading}
                />
                <Button
                  title="Verify & Continue"
                  onPress={handleVerifyOtp}
                  loading={loading}
                  disabled={!isConfigured || otpInput.trim().length < 4}
                />
                <Button
                  title={
                    resendCooldown > 0
                      ? `Resend OTP in ${resendCooldown}s`
                      : 'Resend OTP'
                  }
                  variant="ghost"
                  onPress={handleSendOtp}
                  disabled={loading || !isConfigured || resendCooldown > 0}
                  compact
                />
                <Button
                  title="Change Mobile Number"
                  variant="ghost"
                  onPress={() => {
                    setOtpSentTo(null);
                    setOtpInput('');
                    setResendCooldown(0);
                  }}
                  disabled={loading}
                  compact
                />
              </>
            ) : (
              <Button
                title="Send OTP"
                onPress={handleSendOtp}
                loading={loading}
                disabled={!isConfigured}
              />
            )}
          </View>
        ) : (
          <View style={styles.form}>
            <AppText variant="h2">Sign in with password</AppText>
            <AppText variant="caption" color={Colors.textSecondary}>
              For registered staff, administrators, or password-enabled accounts.
            </AppText>

            <Input
              label="Email or Mobile"
              placeholder="name@example.com or +919876543210"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Input
              label="Password"
              placeholder="Enter password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <Button
              title="Sign In"
              onPress={handlePasswordSignIn}
              loading={loading}
              disabled={!isConfigured}
            />
          </View>
        )}
      </Card>

      <View style={styles.trustRow}>
        <Ionicons name="shield-checkmark-outline" size={18} color={Colors.primary} />
        <AppText variant="caption" color={Colors.textSecondary} style={styles.trustText}>
          Verified professionals, upfront price breakdowns, and secure server-verified payments across India.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandBlock: {
    alignItems: 'flex-start',
    gap: Spacing.xs,
    marginTop: Spacing.xl,
  },
  logoMark: {
    width: 52,
    height: 52,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  card: {
    gap: Spacing.lg,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceMuted,
    padding: 4,
    borderRadius: Radius.md,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: Colors.primary,
  },
  form: {
    gap: Spacing.md,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  trustText: {
    flex: 1,
  },
});

