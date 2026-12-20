import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';

import { Button, Card, Input, Screen, Snackbar } from '@/components';
import { useAuth } from '@/hooks/useAuth';
import { colors, spacing, typography } from '@/theme';
import { getFriendlyAuthError } from '@/utils/firebaseErrors';
import { ForgotPasswordFormValues, forgotPasswordSchema } from '@/utils/validation';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { resetPassword, loading } = useAuth();
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    try {
      await resetPassword(values.email);
      setSentEmail(values.email);
    } catch (err) {
      setErrorMsg(getFriendlyAuthError(err));
    }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.title}>Reset password</Text>
        <Text style={styles.subtitle}>
          Enter your account email and we&apos;ll send you a reset link.
        </Text>
      </View>

      {sentEmail ? (
        <Card style={styles.successCard}>
          <Ionicons name="checkmark-circle" size={36} color={colors.success} />
          <Text style={styles.successTitle}>Check your inbox</Text>
          <Text style={styles.successBody}>
            We sent a password reset link to {sentEmail}. Follow the instructions in the
            email to set a new password.
          </Text>
          <Button
            title="Back to Sign In"
            onPress={() => router.replace('/(auth)/login')}
            style={styles.backToLoginBtn}
          />
        </Card>
      ) : (
        <View style={styles.form}>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Email"
                placeholder="you@example.com"
                leftIcon="mail-outline"
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
              />
            )}
          />

          <Button
            title="Send Reset Link"
            onPress={() => {
            void handleSubmit(onSubmit)();
          }}
            loading={loading}
          />
        </View>
      )}

      <Snackbar
        visible={Boolean(errorMsg)}
        message={errorMsg ?? ''}
        variant="error"
        onDismiss={() => setErrorMsg(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  backButton: {
    marginBottom: spacing.base,
    alignSelf: 'flex-start',
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  form: {
    gap: spacing.lg,
  },
  successCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  successTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  successBody: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  backToLoginBtn: {
    marginTop: spacing.sm,
  },
});
