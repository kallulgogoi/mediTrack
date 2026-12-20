import {
  deleteUser,
  EmailAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  updateDoc,
} from 'firebase/firestore';

import { UserProfile, UserSettings } from '@/types';

import { auth, db, requireAuth, requireDb } from './firebase';
import { cancelAllScheduledNotifications } from './notifications';

export async function updateUserSettings(
  uid: string,
  updates: Partial<UserSettings>
): Promise<void> {
  const firestore = db ?? requireDb();
  const userRef = doc(firestore, 'users', uid);
  await updateDoc(userRef, updates);
}

export async function upgradeGuestToFullAccount(
  email: string,
  password: string,
  displayName: string
): Promise<UserProfile> {
  const firebaseAuth = auth ?? requireAuth();
  const currentUser = firebaseAuth.currentUser;
  if (!currentUser) {
    throw new Error('No active user session found.');
  }

  const credential = EmailAuthProvider.credential(email.trim(), password);
  const result = await linkWithCredential(currentUser, credential);
  await updateProfile(result.user, { displayName: displayName.trim() });

  await updateUserSettings(result.user.uid, {
    displayName: displayName.trim(),
  });

  const firestore = db ?? requireDb();
  const snap = await getDocs(collection(firestore, 'users'));
  const matching = snap.docs.find((d) => d.id === result.user.uid);
  const data = (matching?.data() as UserSettings | undefined) ?? {
    displayName: displayName.trim(),
    timezone: 'UTC',
    reminderLeadMinutes: 10,
    missedAlertAfterMinutes: 30,
    snoozeMinutes: 10,
    soundEnabled: true,
    createdAt: new Date().toISOString(),
  };

  return {
    ...data,
    uid: result.user.uid,
    email: result.user.email,
    isAnonymous: false,
  };
}

export async function deleteAccountAndAllData(password?: string): Promise<void> {
  const firebaseAuth = auth ?? requireAuth();
  const firestore = db ?? requireDb();
  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('No authenticated user.');

  if (!user.isAnonymous && user.email) {
    if (!password) {
      throw new Error('Please enter your password to confirm account deletion.');
    }
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
  }

  const uid = user.uid;

  const medsSnap = await getDocs(collection(firestore, 'users', uid, 'medicines'));
  await Promise.all(medsSnap.docs.map((d) => deleteDoc(d.ref)));

  const logsSnap = await getDocs(collection(firestore, 'users', uid, 'doseLogs'));
  await Promise.all(logsSnap.docs.map((d) => deleteDoc(d.ref)));

  await deleteDoc(doc(firestore, 'users', uid));
  await cancelAllScheduledNotifications();
  await deleteUser(user);
}
