import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button } from "../components/Button.js";
import { Icon } from "../components/Icon.js";
import { Input } from "../components/Input.js";
import { Notice } from "../components/Notice.js";
import { getProfile, updatePassword, updateProfile } from "../services/api.js";
import { downloadOfflineBundle, getOfflineSyncStatus } from "../services/offlineSync.js";
import { COLORS, RADIUS, SPACING } from "../utils/theme.js";
import { CONTACT_PHONE, CONTACT_TELEGRAM_URL, OFFICIAL_TELEGRAM_URL } from "../config/constants.js";

export function ProfileScreen({ user, isPremium = false, onNavigatePayments, onUpdateUser, onLogout }) {
  const insets = useSafeAreaInsets();
  const [isEditing, setIsEditing] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Profile fields
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || "");
  const [email, setEmail] = useState(user?.email || "");
  const [notifications, setNotifications] = useState(user?.notifications !== false);

  // Password fields
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Offline sync state
  const [offlineStatus, setOfflineStatus] = useState(null);
  const [downloadingOffline, setDownloadingOffline] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState("");
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [contactExpanded, setContactExpanded] = useState(false);
  const [aboutVisible, setAboutVisible] = useState(false);
  const [linkError, setLinkError] = useState("");

  // Fetch latest user profile and offline status on mount
  useEffect(() => {
    let isMounted = true;
    getProfile()
      .then((res) => {
        if (!isMounted || !res?.user) return;
        const freshUser = res.user;
        if (freshUser.displayName) setDisplayName(freshUser.displayName);
        if (freshUser.phoneNumber) setPhoneNumber(freshUser.phoneNumber);
        if (freshUser.email) setEmail(freshUser.email);
        if (typeof freshUser.notifications === "boolean") setNotifications(freshUser.notifications);
        if (onUpdateUser) onUpdateUser(freshUser);
        AsyncStorage.setItem("ethioprep_user", JSON.stringify(freshUser)).catch(() => {});
      })
      .catch(() => {});

    getOfflineSyncStatus().then((status) => {
      if (isMounted && status) setOfflineStatus(status);
    });

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleSaveProfile() {
    setError("");
    setSuccess("");
    if (!displayName || !email) {
      setError("Name and email are required.");
      return;
    }

    setLoading(true);
    try {
      const result = await updateProfile({
        displayName,
        phoneNumber,
        email,
        notifications
      });
      setSuccess("Profile updated successfully!");
      setIsEditing(false);
      if (result.user) {
        if (result.user.phoneNumber) setPhoneNumber(result.user.phoneNumber);
        if (onUpdateUser) onUpdateUser(result.user);
        AsyncStorage.setItem("ethioprep_user", JSON.stringify(result.user)).catch(() => {});
      }
    } catch (err) {
      setError(err.message || "Failed to update profile.");
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePassword() {
    setError("");
    setSuccess("");
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("All password fields are required.");
      return;
    }

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      await updatePassword(currentPassword, newPassword);
      setSuccess("Password updated successfully!");
      setIsChangingPassword(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err.message || "Failed to update password.");
    } finally {
      setLoading(false);
    }
  }

  function handleCancelEdit() {
    setDisplayName(user?.displayName || "");
    setPhoneNumber(user?.phoneNumber || "");
    setEmail(user?.email || "");
    setNotifications(user?.notifications !== false);
    setIsEditing(false);
    setError("");
  }

  function handleCancelPassword() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setIsChangingPassword(false);
    setError("");
  }

  async function handleDownloadOffline() {
    if (downloadingOffline) return;
    setError("");
    setSuccess("");
    setDownloadingOffline(true);
    setDownloadProgress("Connecting to server...");
    setDownloadPercent(0);
    try {
      const res = await downloadOfflineBundle(
        user?.stream,
        (progress) => {
          if (typeof progress === "string") {
            setDownloadProgress(progress);
          } else {
            setDownloadProgress(progress?.message || "Downloading study materials...");
            setDownloadPercent(Number(progress?.percent || 0));
          }
        },
        { isPremium: Boolean(user?.isPremium) }
      );
      const pdfNote = res.pdfCount > 0 ? ` and ${res.pdfCount} study PDF(s)` : "";
      setSuccess(`Downloaded ${res.questionCount} questions across ${res.examCount} exams${pdfNote} for offline study!`);
      const status = await getOfflineSyncStatus();
      setOfflineStatus(status);
    } catch (err) {
      setError(err.message || "Failed to download offline content. Please check internet connection.");
    } finally {
      setDownloadingOffline(false);
      setDownloadProgress("");
      setDownloadPercent(0);
    }
  }

  async function openExternalLink(url) {
    setLinkError("");
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        setLinkError("This link is not supported on your device.");
        return;
      }
      await Linking.openURL(url);
    } catch {
      setLinkError("Unable to open this link. Please try again.");
    }
  }

  async function openOfficialTelegram() {
    try {
      await Linking.openURL(OFFICIAL_TELEGRAM_URL);
    } catch {
      Alert.alert(
        "Unable to open Telegram",
        "Please check that Telegram is available on your device, then try again."
      );
    }
  }

  const currentPhone = phoneNumber || user?.phoneNumber || "Not set";

  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        style={styles.container}
      >
      <View style={styles.card}>
        <Text style={styles.title}>My Profile</Text>

        <Notice message={error} type="error" />
        <Notice message={success} type="success" />

        {isEditing ? (
          <>
            <Input
              label="Full Name"
              onChangeText={setDisplayName}
              placeholder="Your full name"
              value={displayName}
            />
            <Input
              keyboardType="email-address"
              label="Email"
              onChangeText={setEmail}
              placeholder="student@gmail.com"
              value={email}
            />
            <Input
              keyboardType="phone-pad"
              label="Phone Number"
              onChangeText={setPhoneNumber}
              placeholder="0911000000"
              value={phoneNumber}
            />

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Q&A (Questions & Answers)</Text>
              <Text style={styles.fieldValue}>{user?.profile?.qa || "Available via Telegram channel"}</Text>
              <Text style={styles.fieldNote}>Managed by admin</Text>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Enable Notifications</Text>
              <Switch
                onValueChange={setNotifications}
                trackColor={{ false: COLORS.border, true: COLORS.primary }}
                value={notifications}
              />
            </View>

            <View style={styles.buttonRow}>
              <Button
                loading={loading}
                onPress={handleSaveProfile}
                style={[styles.button, styles.saveButton]}
              >
                Save
              </Button>
              <Button
                onPress={handleCancelEdit}
                style={[styles.button, styles.cancelButton]}
                variant="outline"
              >
                Cancel
              </Button>
            </View>
          </>
        ) : (
          <>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Full Name</Text>
              <Text style={styles.fieldValue}>{user?.displayName || "N/A"}</Text>
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Email</Text>
              <Text style={styles.fieldValue}>{user?.email || "N/A"}</Text>
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Phone Number</Text>
              <Text style={[styles.fieldValue, currentPhone === "Not set" && { color: COLORS.textMuted }]}>
                {currentPhone}
              </Text>
            </View>

            {/* Official Telegram Channel Banner Card */}
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={openOfficialTelegram}
              style={styles.telegramCard}
            >
              <View style={styles.telegramIconCol}>
                <Icon color="#ffffff" name="paper-plane" size={22} />
              </View>
              <View style={styles.telegramTextCol}>
                <View style={styles.telegramTitleRow}>
                  <Text style={styles.telegramTitle}>Burka Exam Official</Text>
                  <Text style={styles.telegramPill}>Official</Text>
                </View>
                <Text style={styles.telegramSubtitle}>
                  Ethiopian Grades 9–12 Exam Preparation Channel
                </Text>
                <Text style={styles.telegramLinkText}>
                  👉 Tap to Join: {OFFICIAL_TELEGRAM_URL.replace(/^https:\/\//, "")}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                setLinkError("");
                setContactExpanded((value) => !value);
              }}
              style={styles.contactRow}
            >
              <View style={styles.contactIcon}>
                <Icon color={COLORS.primary} name="chatbubbles-outline" size={20} />
              </View>
              <Text style={styles.contactTitle}>Contact Me</Text>
              <Icon
                color={COLORS.textMuted}
                name={contactExpanded ? "chevron-up" : "chevron-forward"}
                size={20}
              />
            </TouchableOpacity>

            {contactExpanded && (
              <View style={styles.contactPanel}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => openExternalLink(`tel:${CONTACT_PHONE}`)}
                  style={styles.contactAction}
                >
                  <Icon color={COLORS.primary} name="call-outline" size={18} />
                  <Text style={styles.contactActionText}>Phone: {CONTACT_PHONE}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => openExternalLink(CONTACT_TELEGRAM_URL)}
                  style={styles.contactAction}
                >
                  <Icon color={COLORS.primary} name="paper-plane-outline" size={18} />
                  <Text style={styles.contactActionText}>Telegram: @BurkaJaalalaa</Text>
                </TouchableOpacity>
                {linkError ? <Text style={styles.linkError}>{linkError}</Text> : null}
              </View>
            )}
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Q&A (Questions & Answers)</Text>
              <Text style={styles.fieldValue}>{user?.profile?.qa || "Available via Telegram channel"}</Text>
              <Text style={styles.fieldNote}>Managed by admin</Text>
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Notifications</Text>
              <Text style={styles.fieldValue}>{user?.notifications !== false ? "Enabled" : "Disabled"}</Text>
            </View>

            <Button onPress={() => setIsEditing(true)} style={styles.editButton}>
              Edit Profile
            </Button>
            <Button
              onPress={() => setAboutVisible(true)}
              style={styles.aboutButton}
              variant="outline"
            >
              About
            </Button>
          </>
        )}
      </View>

      {!isEditing && (
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: SPACING.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Icon
                name="cloud-download-outline"
                size={22}
                color={COLORS.primary}
                style={{ marginRight: SPACING.xs }}
              />
              <Text style={[styles.title, { marginBottom: 0 }]}>Offline Study & Practice</Text>
            </View>
            <View style={styles.offlineReadyPill}>
              <Icon name="cloud-done-outline" size={12} color={COLORS.primary} style={{ marginRight: 4 }} />
              <Text style={styles.offlineReadyPillText}>ALL STUDENTS</Text>
            </View>
          </View>

          <Text style={{ fontSize: 13, color: COLORS.textMuted, marginBottom: SPACING.md, lineHeight: 18 }}>
            Download entrance exam questions, answers, and study notes so you can practice anytime without an active internet connection.
          </Text>

          {offlineStatus ? (
            <View style={styles.offlineStatusBox}>
              <Icon name="checkmark-circle" size={18} color={COLORS.primary} style={{ marginRight: 6 }} />
              <Text style={styles.offlineStatusText}>
                Ready Offline: {offlineStatus.questionCount} questions across {offlineStatus.examCount} exams cached.
              </Text>
            </View>
          ) : null}

          {downloadingOffline ? (
            <View style={styles.downloadBanner}>
              <ActivityIndicator color={COLORS.primary} size="small" />
              <View style={{ flex: 1, marginLeft: SPACING.sm }}>
                <Text style={styles.downloadBannerText}>
                  Downloading study materials. Your first download may take 3–5 minutes depending on your internet connection.
                </Text>
                <Text style={styles.downloadBannerStatus}>
                  {downloadProgress}
                  {downloadPercent > 0 ? ` ${downloadPercent}%` : ""}
                </Text>
              </View>
            </View>
          ) : null}

          <Button
            loading={downloadingOffline}
            onPress={handleDownloadOffline}
            style={styles.offlineButton}
            icon="cloud-download-outline"
          >
            {downloadingOffline
              ? downloadProgress || "Downloading..."
              : offlineStatus
              ? "Update Offline Content"
              : "Download Offline Content"}
          </Button>
        </View>
      )}

      {!isEditing && (
        <View style={styles.card}>
          <Text style={styles.title}>Change Password</Text>

          {isChangingPassword ? (
            <>
              <Input
                label="Current Password"
                onChangeText={setCurrentPassword}
                placeholder="Enter current password"
                secureTextEntry
                value={currentPassword}
              />
              <Input
                label="New Password"
                onChangeText={setNewPassword}
                placeholder="Min 8 characters"
                secureTextEntry
                value={newPassword}
              />
              <Input
                label="Confirm New Password"
                onChangeText={setConfirmPassword}
                placeholder="Confirm new password"
                secureTextEntry
                value={confirmPassword}
              />

              <View style={styles.buttonRow}>
                <Button
                  loading={loading}
                  onPress={handleChangePassword}
                  style={[styles.button, styles.saveButton]}
                >
                  Update
                </Button>
                <Button
                  onPress={handleCancelPassword}
                  style={[styles.button, styles.cancelButton]}
                  variant="outline"
                >
                  Cancel
                </Button>
              </View>
            </>
          ) : (
            <Button onPress={() => setIsChangingPassword(true)} style={styles.passwordButton}>
              Change Password
            </Button>
          )}
        </View>
      )}

      {onLogout && (
        <View style={styles.card}>
          <Text style={[styles.title, { color: COLORS.danger }]}>Account Session</Text>
          <Text style={{ fontSize: 13, color: COLORS.textMuted, marginBottom: SPACING.md }}>
            Signing out will end your current session on this device.
          </Text>
          <Button
            icon="log-out-outline"
            onPress={onLogout}
            style={styles.logoutButton}
            variant="danger"
          >
            Log Out
          </Button>
        </View>
      )}
      </ScrollView>
    <Modal
      animationType="fade"
      onRequestClose={() => setAboutVisible(false)}
      transparent
      visible={aboutVisible}
    >
      <View style={styles.aboutBackdrop}>
        <View style={styles.aboutModal}>
          <Text style={styles.aboutTitle}>Application Name</Text>
          <Text style={styles.aboutAppName}>Burka Exam</Text>
          <Text style={styles.aboutTitle}>Description</Text>
          <Text style={styles.aboutDescription}>
            Offline-capable exam preparation app for Ethiopian Grades 9–12 students featuring past national entrance exam questions (2013–2018 E.C.), study notes, and practice tools.
          </Text>
          <Text style={styles.aboutTitle}>App Version</Text>
          <Text style={styles.aboutVersion}>
            {Constants.expoConfig?.version ?? "1.0.0"}
          </Text>
          <Button onPress={() => setAboutVisible(false)} style={styles.aboutCloseButton}>
            Close
          </Button>
        </View>
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: SPACING.lg
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    marginBottom: SPACING.lg,
    elevation: 2
  },
  title: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.primary,
    marginBottom: SPACING.lg
  },
  field: {
    marginBottom: SPACING.md,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.textMuted,
    marginBottom: 4
  },
  fieldValue: {
    fontSize: 16,
    color: COLORS.text,
    fontWeight: "500"
  },
  fieldNote: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontStyle: "italic",
    marginTop: 2
  },
  telegramCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0F9FF",
    borderWidth: 1.5,
    borderColor: "#0284C7",
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
    gap: SPACING.sm
  },
  telegramIconCol: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#0284C7",
    alignItems: "center",
    justifyContent: "center"
  },
  telegramTextCol: {
    flex: 1,
    minWidth: 0
  },
  telegramTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6
  },
  telegramTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#0369A1",
    flexShrink: 1
  },
  telegramPill: {
    backgroundColor: "#0284C7",
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8
  },
  telegramSubtitle: {
    fontSize: 12,
    color: "#0F172A",
    fontWeight: "600",
    marginTop: 2,
    lineHeight: 16
  },
  telegramLinkText: {
    fontSize: 11,
    color: "#0284C7",
    fontWeight: "700",
    marginTop: 4,
    textDecorationLine: "underline"
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.lg,
    paddingVertical: SPACING.sm
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text
  },
  buttonRow: {
    flexDirection: "row",
    gap: SPACING.sm,
    marginTop: SPACING.sm
  },
  button: {
    flex: 1
  },
  saveButton: {
    flex: 1
  },
  cancelButton: {
    flex: 1
  },
  editButton: {
    marginTop: SPACING.md
  },
  aboutButton: {
    marginTop: SPACING.sm
  },
  contactRow: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    backgroundColor: COLORS.surfaceMuted
  },
  contactIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primary + "12",
    marginRight: SPACING.sm
  },
  contactTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800"
  },
  contactPanel: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginTop: -SPACING.sm,
    marginBottom: SPACING.md,
    backgroundColor: COLORS.surfaceMuted
  },
  contactAction: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm
  },
  contactActionText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "700"
  },
  linkError: {
    color: COLORS.danger,
    fontSize: 12,
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.xs
  },
  aboutBackdrop: {
    flex: 1,
    justifyContent: "center",
    padding: SPACING.lg,
    backgroundColor: "rgba(10, 18, 30, 0.65)"
  },
  aboutModal: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl
  },
  aboutTitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "800",
    marginTop: SPACING.sm,
    marginBottom: 4
  },
  aboutAppName: {
    color: COLORS.primary,
    fontSize: 22,
    fontWeight: "900"
  },
  aboutDescription: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 21
  },
  aboutVersion: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "700"
  },
  aboutCloseButton: {
    marginTop: SPACING.lg
  },
  passwordButton: {
    marginTop: SPACING.sm
  },
  offlineStatusBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primary + "12",
    borderColor: COLORS.primary + "30",
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md
  },
  offlineStatusText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: "700",
    flex: 1
  },
  downloadBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: COLORS.primary + "12",
    borderColor: COLORS.primary + "30",
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md
  },
  downloadBannerText: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600"
  },
  downloadBannerStatus: {
    color: COLORS.primary,
    fontSize: 12,
    marginTop: 4,
    fontWeight: "800"
  },
  offlineButton: {
    marginTop: SPACING.xs
  },
  lockBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(240, 160, 48, 0.14)",
    borderColor: "rgba(240, 160, 48, 0.35)",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm
  },
  lockBadgePillText: {
    color: COLORS.gold,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5
  },
  lockedNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(240, 160, 48, 0.10)",
    borderColor: "rgba(240, 160, 48, 0.30)",
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md
  },
  lockedNoticeText: {
    fontSize: 12,
    color: COLORS.gold,
    fontWeight: "700",
    flex: 1
  },
  offlineReadyPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 168, 132, 0.12)",
    borderColor: "rgba(0, 168, 132, 0.35)",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full
  },
  offlineReadyPillText: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.primary,
    letterSpacing: 0.5
  }
});
