# MediTrack

A personal mobile medicine-tracking app built with React Native, Expo Router, TypeScript, and Firebase.

## Features
- **Authentication**: Email/Password sign-up & login, password reset, and anonymous Guest mode with one-tap upgrade to a full account.
- **Medicine Management**: Add/edit medicines with dosage, unit, form, color/icon, food instructions, flexible schedules (`daily`, `weekdays`, `everyNDays`, `weekly`), up to 8 daily doses, stock tracking with refill run-out estimates, and 10-second undoable soft-delete.
- **Daily Dose Tracking**: Time-of-day timeline (Morning/Afternoon/Evening/Night), progress ring, streak counter, next-dose countdown, one-tap "Mark as Taken" with exact timestamp & delay calculation, "Take all due", skip with reasons, custom taken time, and notes.
- **Smart Local Notifications**: 3-tier local reminders (lead reminder, on-time alert, 2x missed follow-up alerts) with "Taken" and "Snooze" notification actions, rolling 7-day scheduling (iOS 64-notification cap safe), and missed-dose backfill.
- **Analytics & History**: Adherence %, trend delta, streaks, daily & time-of-day bar charts, 35-day heatmap, per-medicine ranking, smart insights, and a monthly calendar with status dots & chronological log.
- **Security & Export**: Biometric/PIN App Lock (`expo-local-authentication`), CSV & PDF report export (`expo-print` + `expo-sharing`), and full account/data deletion.

## Project Structure

```text
src/
├── app/                # Expo Router file-based routes
│   ├── (auth)/         # Welcome, Login, Register, Forgot Password
│   ├── (tabs)/         # Today, Medicines, Stats, Settings
│   ├── medicine/       # Medicine detail ([id]) & Add/Edit form
│   ├── modals/         # Notification permission modal
│   ├── history.tsx     # Monthly calendar & chronological log
│   ├── onboarding.tsx  # 3-slide first-launch tour
│   └── _layout.tsx     # Root navigator, ErrorBoundary, AppLockGate, AuthGate
├── components/         # Reusable dark-themed UI components
├── constants/          # Medicine options, defaults
├── hooks/              # useAuth, useMedicines, useTodayDoses, useStats, useUndoableDelete
├── services/           # Firebase, doseEngine, doseLogs, notifications, exportData, seedDemoData
├── store/              # Zustand state stores
├── theme/              # Colors, spacing, radius, typography, shadows
├── types/              # TypeScript domain models
└── utils/              # Schedule, refill, undo manager, validation, error formatters
```

## Firestore Data Model

All user data is scoped under `users/{uid}` and protected by `firestore.rules`.

- `users/{uid}`: Profile, notification preferences, quiet hours, undo window, time/week preferences, app lock.
- `users/{uid}/medicines/{medicineId}`: Medicine metadata, schedule, stock, and soft-delete fields (`deletedAt`, `pendingDeleteUntil`).
- `users/{uid}/doseLogs/{logId}`: Deterministic ID `${medicineId}_${scheduledDate}_${doseTimeId}` preventing duplicate dose logs.

### Offline Support
The Firebase JS SDK caches Firestore reads and queues writes offline in memory during a session. When offline, MediTrack displays an `"Offline — changes are cached locally and will sync automatically"` banner on the Today screen and syncs queued writes when connectivity returns.

## Setup & Running

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your `EXPO_PUBLIC_FIREBASE_*` keys.
3. Deploy Firestore rules and indexes:
   ```bash
   firebase deploy --only firestore
   ```
4. Start the app:
   ```bash
   npx expo start
   ```
5. Run checks & tests:
   ```bash
   npx tsc --noEmit
   npx expo lint
   npx jest
   ```

## Building with EAS

```bash
npx eas-cli@latest build --profile development --platform android
npx eas-cli@latest build --profile preview --platform all
npx eas-cli@latest build --profile production --platform all
```

## Known Limitations & Notifications Notes
- **Expo Go**: Expo Go has limited support for custom notification categories and background action buttons ("Taken" / "Snooze"). Use an EAS development build (`eas build --profile development`) to test notifications reliably on a physical device.
- **Android Battery Optimization**: On Android 12+, allow **Alarms & reminders** and set battery usage to **Unrestricted** in App Info so reminders are not delayed by Doze mode.
