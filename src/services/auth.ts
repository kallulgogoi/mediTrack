import {
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';

import { DEFAULT_USER_SETTINGS } from '@/constants/medicines';
import { UserProfile, UserSettings } from '@/types';

import { auth, db, requireAuth, requireDb } from './firebase';

function getDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function ensureUserProfile(
  user: User,
  fallbackDisplayName?: string
): Promise<UserProfile> {
  const firestore = db ?? requireDb();
  const userRef = doc(firestore, 'users', user.uid);
  const snapshot = await getDoc(userRef);

  if (snapshot.exists()) {
    const data = snapshot.data() as UserSettings;
    return {
      ...data,
      uid: user.uid,
      email: user.email,
      isAnonymous: user.isAnonymous,
    };
  }

  const displayName =
    fallbackDisplayName?.trim() ||
    user.displayName?.trim() ||
    (user.isAnonymous ? 'Guest' : 'MediTrack User');

  const newSettings: UserSettings = {
    displayName,
    timezone: getDeviceTimezone(),
    reminderLeadMinutes: DEFAULT_USER_SETTINGS.reminderLeadMinutes,
    missedAlertAfterMinutes: DEFAULT_USER_SETTINGS.missedAlertAfterMinutes,
    snoozeMinutes: DEFAULT_USER_SETTINGS.snoozeMinutes,
    soundEnabled: DEFAULT_USER_SETTINGS.soundEnabled,
    createdAt: new Date().toISOString(),
  };

  await setDoc(userRef, {
    ...newSettings,
    createdAt: serverTimestamp(),
  });

  return {
    ...newSettings,
    uid: user.uid,
    email: user.email,
    isAnonymous: user.isAnonymous,
  };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<UserProfile> {
  const firebaseAuth = auth ?? requireAuth();
  const credential = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
  await updateProfile(credential.user, { displayName: displayName.trim() });
  return ensureUserProfile(credential.user, displayName.trim());
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile> {
  const firebaseAuth = auth ?? requireAuth();
  const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  return ensureUserProfile(credential.user);
}

export async function signInAsGuest(): Promise<UserProfile> {
  const firebaseAuth = auth ?? requireAuth();
  const credential = await signInAnonymously(firebaseAuth);
  return ensureUserProfile(credential.user, 'Guest');
}

export async function resetPassword(email: string): Promise<void> {
  const firebaseAuth = auth ?? requireAuth();
  await sendPasswordResetEmail(firebaseAuth, email.trim());
}

export async function signOut(): Promise<void> {
  const firebaseAuth = auth ?? requireAuth();
  await firebaseSignOut(firebaseAuth);
}
