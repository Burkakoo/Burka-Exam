import * as configcat from "@configcat/sdk";

const SDK_KEY = process.env.EXPO_PUBLIC_CONFIGCAT_SDK_KEY?.trim();
const DEFAULT_SETTINGS = {
  maintenanceMode: false,
  maintenanceMessage: "We are carrying out maintenance. Please try again later."
};

const listeners = new Set();
let configCatClient = null;
let missingKeyWarningShown = false;
let clientInitializationFailed = false;
let settingsReadGeneration = 0;

function getClient() {
  if (!SDK_KEY || clientInitializationFailed) return null;
  if (configCatClient) return configCatClient;

  try {
    configCatClient = configcat.getClient(
      SDK_KEY,
      configcat.PollingMode.AutoPoll,
      {
        pollIntervalSeconds: 60,
        setupHooks: (hooks) => {
          hooks.on("configChanged", () => {
            void publishSettings();
          });
        }
      }
    );
  } catch (error) {
    clientInitializationFailed = true;
    console.warn("[ConfigCat] Could not initialize SDK:", error?.message || error);
    return null;
  }
  return configCatClient;
}

async function readSettings() {
  const client = getClient();
  if (!client) return DEFAULT_SETTINGS;

  try {
    const [maintenanceMode, maintenanceMessage] = await Promise.all([
      client.getValueAsync("maintenance_mode", DEFAULT_SETTINGS.maintenanceMode),
      client.getValueAsync("maintenance_message", DEFAULT_SETTINGS.maintenanceMessage)
    ]);

    return {
      maintenanceMode,
      maintenanceMessage:
        typeof maintenanceMessage === "string" && maintenanceMessage.trim()
          ? maintenanceMessage.trim()
          : DEFAULT_SETTINGS.maintenanceMessage
    };
  } catch (error) {
    console.warn("[ConfigCat] Could not read remote settings:", error?.message || error);
    return DEFAULT_SETTINGS;
  }
}

async function publishSettings() {
  const generation = ++settingsReadGeneration;
  const settings = await readSettings();
  if (generation !== settingsReadGeneration) return;
  for (const listener of listeners) {
    listener(settings);
  }
}

export function subscribeToRemoteSettings(listener) {
  listeners.add(listener);

  if (!getClient()) {
    if (!SDK_KEY && !missingKeyWarningShown) {
      console.warn("[ConfigCat] Set EXPO_PUBLIC_CONFIGCAT_SDK_KEY to enable remote settings.");
      missingKeyWarningShown = true;
    }
    listener(DEFAULT_SETTINGS);
  } else {
    void publishSettings();
  }

  return () => {
    listeners.delete(listener);
  };
}
