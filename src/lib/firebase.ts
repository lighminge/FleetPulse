import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

// 沿用既有 Car-Plan Firebase 專案設定 (github-car)，亦支援透過 VITE_FIREBASE_* 環境變數覆寫
const firebaseConfig = {
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ||
    'AIzaSyBP4iJdYf4Y3Q1NxX2p4853VQzp1lEk5Kw',
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    'github-car.firebaseapp.com',
  projectId:
    (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ||
    'github-car',
  storageBucket:
    (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ||
    'github-car.firebasestorage.app',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ||
    '742052661752',
  appId:
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ||
    '1:742052661752:web:ef56807ea5b31282f82e0d',
  measurementId:
    (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined) ||
    'G-M0291K772X',
};

const RECAPTCHA_SITE_KEY =
  (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined) ||
  '6Lf8j70sAAAAABP5S5I9W_x0MwtXjx7ZuRsX8uP1';

/** 將系統帳號轉換為 Firebase Auth Email/Password 對應之電子郵件 */
export function resolveAccountAuthEmail(
  username: string,
  accountEmail?: string
): string {
  const cleanedEmail = (accountEmail || '').trim().toLowerCase();
  if (cleanedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
    return cleanedEmail;
  }
  const cleanedUser = username.trim().toLowerCase();
  if (cleanedUser.includes('@')) {
    return cleanedUser;
  }
  const safeLocal = cleanedUser.replace(/[^a-z0-9._-]/g, '_') || 'user';
  return `${safeLocal}@fleetpulse.local`;
}

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

let appCheckInitialized = false;

export function ensureAppCheck(): void {
  if (appCheckInitialized || typeof window === 'undefined') return;
  appCheckInitialized = true;

  try {
    const hostname = window.location.hostname;
    const isLocalDevHost =
      import.meta.env.DEV &&
      (hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]');

    // 嚴格限定僅在「開發模式 + 本機回環介面」啟用 App Check Debug Token，
    // 防止任何正式環境或自訂網域誤開除錯模式。
    if (isLocalDevHost) {
      (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
        true;
    }

    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (e) {
    console.warn('App Check 初始化略過或失敗:', e);
  }
}

export const auth = getAuth(app);
export const db = getFirestore(app);
