import React, { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../components/Button.js";
import { Input } from "../components/Input.js";
import { Notice } from "../components/Notice.js";
import { login, register } from "../services/api.js";
import { Icon } from "../components/Icon.js";
import { COLORS, RADIUS, SPACING } from "../utils/theme.js";
import { VerifyEmailScreen } from "./VerifyEmailScreen.js";
import { ForgotPasswordScreen } from "./ForgotPasswordScreen.js";
import { isValidGmail, normalizeEmail } from "../utils/validation.js";

export function AuthScreen({ onLoginSuccess }) {
  const [screen, setScreen] = useState("auth"); // 'auth' | 'verify' | 'forgot'
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [stream, setStream] = useState("natural"); // 'natural' | 'social'
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  const nameRef = useRef(null);
  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  async function handleSubmit() {
    setError("");
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || !password) {
      setError("Please provide both email and password.");
      return;
    }
    if (!isValidGmail(normalizedEmail)) {
      setError("Please use a valid @gmail.com email address.");
      return;
    }

    if (isRegister && !displayName) {
      setError("Please provide your full name.");
      return;
    }

    setLoading(true);
    try {
      if (isRegister) {
        const result = await register({ email: normalizedEmail, password, displayName, phoneNumber, stream });
        // Registration now requires email verification
        if (result.requiresVerification) {
          setPendingVerificationEmail(normalizedEmail);
          setScreen("verify");
        } else {
          onLoginSuccess(result.user);
        }
      } else {
        const result = await login(normalizedEmail, password);
        onLoginSuccess(result.user);
      }
    } catch (err) {
      // Check if login returned requiresVerification
      if (err.message && err.message.includes("verify your email")) {
        setPendingVerificationEmail(normalizedEmail);
        setScreen("verify");
        return;
      }
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  // Show Verify Email screen
  if (screen === "verify") {
    return (
      <VerifyEmailScreen
        email={pendingVerificationEmail}
        password={password}
        onEmailUpdated={(updatedEmail) => {
          setPendingVerificationEmail(updatedEmail);
          setEmail(updatedEmail);
        }}
        onVerified={(user) => onLoginSuccess(user)}
        onBack={() => {
          setScreen("auth");
          setIsRegister(false);
          setError("");
        }}
      />
    );
  }

  // Show Forgot Password screen
  if (screen === "forgot") {
    return (
      <ForgotPasswordScreen
        onBack={() => {
          setScreen("auth");
          setError("");
        }}
        onResetSuccess={() => {
          setScreen("auth");
          setIsRegister(false);
          setError("");
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
      <View style={styles.card}>
        <View style={{ alignItems: "center", marginBottom: SPACING.sm }}>
          <Image
            source={require("../../assets/icon.png")}
            style={{ width: 76, height: 76, borderRadius: 38 }}
            resizeMode="contain"
          />
        </View>
        <Text style={styles.brand}>Burka Exam</Text>
        <Text style={styles.subtitle}>
          {isRegister ? "Create your preparation account" : "Sign in to continue your preparation"}
        </Text>

        <Notice message={error} type="error" />

        {isRegister && (
          <>
            <Input
              ref={nameRef}
              label="Full Name"
              onChangeText={setDisplayName}
              placeholder="e.g. Abebe Bikila"
              returnKeyType="next"
              onSubmitEditing={() => phoneRef.current?.focus()}
              value={displayName}
            />

            <Text style={styles.streamLabel}>Choose Your Stream</Text>
            <View style={styles.streamPickerRow}>
              <TouchableOpacity
                onPress={() => setStream("natural")}
                style={[
                  styles.streamOption,
                  stream === "natural" && styles.streamOptionActive
                ]}
              >
                <Text
                  style={[
                    styles.streamOptionText,
                    stream === "natural" && styles.streamOptionTextActive
                  ]}
                >
                  <Icon color={stream === "natural" ? COLORS.primary : COLORS.textMuted} name="flask-outline" size={15} />{"  "}Natural Science
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setStream("social")}
                style={[
                  styles.streamOption,
                  stream === "social" && styles.streamOptionActive
                ]}
              >
                <Text
                  style={[
                    styles.streamOptionText,
                    stream === "social" && styles.streamOptionTextActive
                  ]}
                >
                  <Icon color={stream === "social" ? COLORS.primary : COLORS.textMuted} name="library-outline" size={15} />{"  "}Social Science
                </Text>
              </TouchableOpacity>
            </View>

            <Input
              ref={phoneRef}
              keyboardType="phone-pad"
              label="Phone Number (Optional)"
              onChangeText={setPhoneNumber}
              placeholder="0911000000"
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
              value={phoneNumber}
            />
          </>
        )}

        <Input
          ref={emailRef}
          keyboardType="email-address"
          label="Email Address"
          onChangeText={setEmail}
          placeholder="student@gmail.com"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          value={email}
        />

        <Input
          ref={passwordRef}
          label="Password"
          onChangeText={setPassword}
          placeholder="Min 8 characters"
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
          secureTextEntry
          value={password}
        />

        {/* Forgot Password link — login mode only */}
        {!isRegister && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              setScreen("forgot");
              setError("");
            }}
            style={styles.forgotBtn}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </TouchableOpacity>
        )}

        <Button loading={loading} onPress={handleSubmit} style={styles.submitBtn}>
          {isRegister ? "Create Account" : "Sign In"}
        </Button>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            setIsRegister(!isRegister);
            setError("");
          }}
          style={styles.switchBtn}
        >
          <Text style={styles.switchText}>
            {isRegister
              ? "Already have an account? Sign In"
              : "Don't have an account? Sign Up"}
          </Text>
        </TouchableOpacity>
      </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primary
  },
  keyboardView: {
    flex: 1
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    margin: SPACING.lg,
    elevation: 4
  },
  brand: {
    fontSize: 28,
    fontWeight: "900",
    color: COLORS.primary,
    textAlign: "center"
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg
  },
  submitBtn: {
    marginTop: SPACING.sm
  },
  forgotBtn: {
    alignItems: "flex-end",
    marginBottom: SPACING.xs
  },
  forgotText: {
    color: COLORS.primary,
    fontWeight: "700",
    fontSize: 13
  },
  switchBtn: {
    marginTop: SPACING.lg,
    alignItems: "center"
  },
  switchText: {
    color: COLORS.primary,
    fontWeight: "700",
    fontSize: 13
  },
  streamLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: SPACING.xs
  },
  streamPickerRow: {
    flexDirection: "row",
    gap: SPACING.sm,
    marginBottom: SPACING.md
  },
  streamOption: {
    flex: 1,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    alignItems: "center"
  },
  streamOptionActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryBg
  },
  streamOptionText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted
  },
  streamOptionTextActive: {
    color: COLORS.primary,
    fontWeight: "900"
  }
});
