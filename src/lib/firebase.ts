import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

// 沿用既有 Car-Plan Firebase 專案設定 (github-car)
const firebaseConfig = {
  apiKey: 'AIzaSyBP4iJdYf4Y3Q1NxX2p4853VQzp1lEk5Kw',
  authDomain: 'github-car.firebaseapp.com',
  projectId: 'github-car',
  storageBucket: 'github-car.firebasestorage.app',
  messagingSenderId: '742052661752',
  appId: '1:742052661752:web:ef56807ea5b31282f82e0d',
  measurementId: 'G-M0291K772X',
};

const RECAPTCHA_SITE_KEY = '6Lf8j70sAAAAABP5S5I9W_x0MwtXjx7ZuRsX8uP1';

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

let appCheckInitialized = false;

export function ensureAppCheck(): void {
  if (appCheckInitialized || typeof window === 'undefined') return;
  appCheckInitialized = true;

  try {
    const hostname = window.location.hostname;
    const isProd =
      hostname.includes('github.io') || hostname.includes('firebaseapp.com');

    if (!isProd) {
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
