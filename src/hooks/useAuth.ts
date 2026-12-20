import { useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';

import {
  ensureUserProfile,
  resetPassword,
  signInAsGuest,
  signInWithEmail,
  signOut,
  signUpWithEmail,
} from '@/services/auth';
import { auth, isFirebaseConfigured } from '@/services/firebase';
import { useAuthStore } from '@/store/useAuthStore';

/**
 * Mount once in the root layout to keep Zustand auth state synchronized
 * with Firebase Auth persistence.
 */
export function useAuthListener() {
  const setUser = useAuthStore((s) => s.setUser);
  const setProfile = useAuthStore((s) => s.setProfile);
  const setInitialized = useAuthStore((s) => s.setInitialized);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setInitialized(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);

      if (firebaseUser) {
        try {
          const profile = await ensureUserProfile(firebaseUser);
          setProfile(profile);
        } catch (err) {
          console.warn('Failed to load user profile:', err);
        }
      } else {
        setProfile(null);
      }

      setInitialized(true);
    });

    return unsubscribe;
  }, [setInitialized, setProfile, setUser]);
}

export function useAuth() {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const initialized = useAuthStore((s) => s.initialized);
  const loading = useAuthStore((s) => s.loading);
  const setLoading = useAuthStore((s) => s.setLoading);
  const setProfile = useAuthStore((s) => s.setProfile);

  const handleSignIn = async (email: string, password: string) => {
    setLoading(true);
    try {
      const nextProfile = await signInWithEmail(email, password);
      setProfile(nextProfile);
      return nextProfile;
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (email: string, password: string, displayName: string) => {
    setLoading(true);
    try {
      const nextProfile = await signUpWithEmail(email, password, displayName);
      setProfile(nextProfile);
      return nextProfile;
    } finally {
      setLoading(false);
    }
  };

  const handleSignInAsGuest = async () => {
    setLoading(true);
    try {
      const nextProfile = await signInAsGuest();
      setProfile(nextProfile);
      return nextProfile;
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await signOut();
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (email: string) => {
    setLoading(true);
    try {
      await resetPassword(email);
    } finally {
      setLoading(false);
    }
  };

  return {
    user,
    profile,
    initialized,
    loading,
    isAuthenticated: Boolean(user),
    isAnonymous: Boolean(user?.isAnonymous),
    signIn: handleSignIn,
    signUp: handleSignUp,
    signInAsGuest: handleSignInAsGuest,
    signOut: handleSignOut,
    resetPassword: handleResetPassword,
  };
}
