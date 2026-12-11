# ConfigCat remote settings

The mobile app uses ConfigCat's official JavaScript SDK to fetch settings while
it runs. Changes to ConfigCat settings do not require a new APK. The app checks
for updates automatically (about once per minute) and shows a full-screen
maintenance notice when maintenance mode is enabled. If ConfigCat is not
configured or cannot be reached, maintenance mode defaults to off so offline
practice remains available.

## Configure ConfigCat

1. Create a ConfigCat project and copy its **SDK Key** from the dashboard.
   The mobile SDK key is read-only and will be included in the APK; do not use
   a management/API key here.
2. In the app's ConfigCat environment, create these settings with the exact
   keys and types:

   | Key | Type | Default |
   | --- | --- | --- |
   | `maintenance_mode` | Boolean | `false` |
   | `maintenance_message` | Text | `We are carrying out maintenance. Please try again later.` |
   | `minimum_app_version_code` | Number | `0` |
   | `required_update_message` | Text | `Please update Burka Exam to continue.` |
   | `update_download_url` | Text | `https://github.com/Burkakoo/Burka-Exam/releases/latest` |

3. Set `maintenance_mode` to `true` and edit `maintenance_message` to put the
   app into maintenance mode. Set it back to `false` to reopen the app.
4. To require an app update, set `minimum_app_version_code` to the Android
   `versionCode` in `Mobile/app.json` for the release you want users to install.
   For example, set it to `38` after Build 38 is published to require Build 37
   and older installs to update. Set `required_update_message` to the text shown
   on the blocking update screen and `update_download_url` to the APK download
   page. Do not raise the minimum until that APK is available; older builds will
   be blocked from using the app until updated.

The app compares the configured minimum against its installed Android build
version. The setting is checked on launch and refreshed about once per minute
while the app is running. If ConfigCat is unreachable, the minimum defaults to
`0`, so the app does not block users based on a missing remote value.

## Provide the SDK key to builds

For local development, copy `Mobile/.env.example` to `Mobile/.env` and set
`EXPO_PUBLIC_CONFIGCAT_SDK_KEY` to the SDK key. Expo loads `EXPO_PUBLIC_`
variables into the JavaScript bundle, so restart Expo after changing `.env`.

The GitHub Actions APK workflow reads the repository secret
`EXPO_PUBLIC_CONFIGCAT_SDK_KEY`. Add the same SDK key under **Settings >
Secrets and variables > Actions > New repository secret** before triggering a
build. If you build with EAS instead, add the variable to the EAS environment
used by the selected build profile.

The SDK key is visible in the installed app by design: ConfigCat mobile keys
are read-only and cannot change project settings. Never put a ConfigCat
management/API key in the mobile app.
