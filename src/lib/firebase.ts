import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

// In-memory manual JWT & OAuth registration intent (never persisted in localStorage/sessionStorage)
let manualAccessToken: string | null = null;
let pendingOAuthRole: 'PATIENT' | 'DOCTOR' = 'PATIENT';

export function setManualToken(token: string | null) {
  manualAccessToken = token;
}

export function getManualToken(): string | null {
  return manualAccessToken;
}

export function setPendingOAuthRole(role: 'PATIENT' | 'DOCTOR') {
  pendingOAuthRole = role;
}

export function getPendingOAuthRole(): 'PATIENT' | 'DOCTOR' {
  return pendingOAuthRole;
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export const logOut = async () => {
  manualAccessToken = null;
  pendingOAuthRole = 'PATIENT';
  if (auth.currentUser) {
    await signOut(auth);
  }
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  let token = manualAccessToken;
  if (!token) {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Authentication required. Please sign in.');
    }
    token = await user.getIdToken();
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!manualAccessToken) {
    headers.set('x-oauth-role', pendingOAuthRole);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
