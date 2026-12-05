import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Glass } from '@/components/glass/Glass';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/lib/AuthProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { MaxContentWidth, Radius, Spacing } from '@/theme/tokens';
import { ScreenGlow } from '@/features/leaderboard/GlowBackground';

type Mode = 'sign-in' | 'sign-up' | 'forgot' | 'reset';

export default function SignInScreen() {
  const { signIn, signUp, requestPasswordReset, resetPassword } = useAuth();
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [teamCode, setTeamCode] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signingUp = mode === 'sign-up';
  const forgot = mode === 'forgot';
  const resetting = mode === 'reset';
  const codeDigits = code.replace(/\D/g, '');
  const ready = signingUp
    ? fullName.trim() && email.trim() && password.length >= 8 && teamCode.trim()
    : forgot
      ? email.trim().includes('@')
      : resetting
        ? codeDigits.length >= 6 && password.length >= 8
        : email.trim() && password;

  function go(next: Mode) {
    setMode(next);
    setError(null);
    setNote(null);
    if (next === 'reset' || next === 'forgot') setPassword('');
  }

  async function sendCode() {
    setBusy(true);
    const failed = await requestPasswordReset(email);
    setBusy(false);
    if (failed) return setError(failed);
    setCode('');
    go('reset');
    setNote(`We emailed a code to ${email.trim().toLowerCase()}. It can take a minute; check spam if it doesn’t show up.`);
  }

  async function submit() {
    if (!ready || busy) return;
    if (forgot) return sendCode();
    setBusy(true);
    setError(
      signingUp
        ? await signUp({ fullName, email, password, teamCode })
        : resetting
          ? await resetPassword({ email, code: codeDigits, password })
          : await signIn(email, password),
    );
    setBusy(false);
  }

  const intro = signingUp
    ? 'Create your account. You’ll need the team code from your upline.'
    : forgot
      ? 'Enter your account email and we’ll send you a code to set a new password.'
      : resetting
        ? 'Enter the code from the email and choose a new password.'
        : 'On Pulse Board? Sign in with the same email and password you use there.';
  const buttonLabel = signingUp ? 'Create account' : forgot ? 'Email me a code' : resetting ? 'Save password and sign in' : 'Sign in';

  const field = [styles.input, { color: colors.text, backgroundColor: colors.fill }];
  const placeholder = colors.textTertiary;

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenGlow />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.center} keyboardShouldPersistTaps="handled">
          <View style={styles.column}>
            <View style={styles.hero}>
              <BrandLogo width={220} style={styles.logo} />
              <Text variant="subheadline" color="textSecondary" style={styles.centerText}>
                {intro}
              </Text>
            </View>

            <Glass radius={Radius.xl} style={styles.form}>
              {signingUp ? (
                <>
                  <TextInput
                    style={field}
                    placeholder="Name (e.g. David & Samantha Park)"
                    placeholderTextColor={placeholder}
                    autoCapitalize="words"
                    textContentType="name"
                    value={fullName}
                    onChangeText={setFullName}
                  />
                  <Text variant="caption" color="textTertiary" style={styles.hint}>
                    Couples share one account: both first names and your last name.
                  </Text>
                </>
              ) : null}
              {note ? (
                <Text variant="footnote" color="textSecondary">
                  {note}
                </Text>
              ) : null}
              {resetting ? null : (
                <TextInput
                  style={field}
                  placeholder="Email"
                  placeholderTextColor={placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType={signingUp ? 'emailAddress' : 'username'}
                  value={email}
                  onChangeText={setEmail}
                  onSubmitEditing={forgot ? submit : undefined}
                />
              )}
              {resetting ? (
                <TextInput
                  style={[field, code ? styles.code : null]}
                  placeholder="Code from the email"
                  placeholderTextColor={placeholder}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={10}
                  value={code}
                  onChangeText={setCode}
                />
              ) : null}
              {forgot ? null : (
                <View>
                  <TextInput
                    style={[field, styles.passwordInput]}
                    placeholder={signingUp || resetting ? (resetting ? 'New password (8+ characters)' : 'Password (8+ characters)') : 'Password'}
                    placeholderTextColor={placeholder}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType={signingUp || resetting ? 'newPassword' : 'password'}
                    autoComplete={signingUp || resetting ? 'new-password' : 'current-password'}
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={submit}
                  />
                  {/* Lets people check what they typed, so a slip doesn't lock them out. */}
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    style={styles.showToggle}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}>
                    <Text variant="subheadline" style={{ color: colors.brandText, fontWeight: '600' }}>
                      {showPassword ? 'Hide' : 'Show'}
                    </Text>
                  </Pressable>
                </View>
              )}
              {signingUp ? (
                <TextInput
                  style={field}
                  placeholder="Team code"
                  placeholderTextColor={placeholder}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  value={teamCode}
                  onChangeText={setTeamCode}
                  onSubmitEditing={submit}
                />
              ) : null}
              {error ? (
                <Text variant="footnote" style={{ color: colors.danger }}>
                  {error}
                </Text>
              ) : null}
              <Button label={buttonLabel} onPress={submit} loading={busy} disabled={!ready} />
              {mode === 'sign-in' ? (
                <Pressable onPress={() => go('forgot')} hitSlop={8} style={styles.inlineLink} accessibilityRole="button">
                  <Text variant="subheadline" style={{ color: colors.brandText, fontWeight: '600' }}>
                    Forgot password?
                  </Text>
                </Pressable>
              ) : null}
              {resetting ? (
                <Pressable onPress={busy ? undefined : sendCode} hitSlop={8} style={styles.inlineLink} accessibilityRole="button">
                  <Text variant="subheadline" style={{ color: colors.brandText, fontWeight: '600' }}>
                    Send a new code
                  </Text>
                </Pressable>
              ) : null}
            </Glass>

            <Pressable onPress={() => go(mode === 'sign-in' ? 'sign-up' : 'sign-in')} hitSlop={8} accessibilityRole="button">
              <Text variant="subheadline" color="textSecondary" style={styles.centerText}>
                {mode === 'sign-in' ? 'New to the team? ' : signingUp ? 'Already have an account? ' : 'Remembered it? '}
                <Text variant="subheadline" style={{ color: colors.brandText, fontWeight: '600' }}>
                  {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
                </Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.xl },
  hero: { alignItems: 'center', gap: Spacing.sm },
  logo: { marginBottom: Spacing.md },
  centerText: { textAlign: 'center' },
  form: { padding: Spacing.lg, gap: Spacing.md },
  hint: { marginTop: -Spacing.xs, paddingHorizontal: Spacing.xs },
  inlineLink: { alignSelf: 'center', paddingVertical: Spacing.xs },
  code: { fontSize: 22, letterSpacing: 4, fontVariant: ['tabular-nums'] },
  passwordInput: { paddingRight: 72 },
  showToggle: { position: 'absolute', right: 0, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: Spacing.lg },
  input: { height: 48, borderRadius: Radius.input, paddingHorizontal: Spacing.lg, fontSize: 17 },
});
