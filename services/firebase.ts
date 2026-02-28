import { initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getFirestore, initializeFirestore, Firestore } from "firebase/firestore";
import {
    Auth,
    getAuth,
    initializeAuth,
    // @ts-ignore - getReactNativePersistence is available in React Native but might not be visible to TypeScript
    getReactNativePersistence
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// Your web app's Firebase configuration using environment variables
// Expo automatically loads variables prefixed with EXPO_PUBLIC_
const firebaseConfig = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID
};

console.log("🔥 [Firebase] Config loaded. Project ID:", firebaseConfig.projectId);

// Error check for missing config
if (!firebaseConfig.apiKey) {
    console.error("❌ [Firebase] FATAL: Firebase API Key is missing!");
}

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Debug logging for environment variables (Remove in production)
if (__DEV__) {
    console.log("Firebase Project ID:", firebaseConfig.projectId);
}

// Initialize services
console.log("🔥 [Firebase] Initializing services...");
let db: Firestore;
if (Platform.OS === 'web') {
    try {
        console.log("🔥 [Firebase] Using long-polling for Web...");
        db = initializeFirestore(app, {
            experimentalForceLongPolling: true
        });
    } catch (e) {
        console.log("🔥 [Firebase] Firestore already initialized, getting instance.");
        db = getFirestore(app);
    }
} else {
    db = getFirestore(app);
}

// Use React Native persistence for mobile, default for web
let auth: Auth;
if (Platform.OS === 'web') {
    console.log("🔥 [Firebase] Initializing Auth for Web...");
    auth = getAuth(app);
} else {
    console.log("🔥 [Firebase] Initializing Auth for Mobile...");
    auth = initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage)
    });
}
console.log("🔥 [Firebase] Services initialized successfully.");

// Analytics is only supported in certain environments (like web)
const analytics = isSupported().then(yes => {
    console.log("🔥 [Firebase] Analytics supported:", yes);
    return yes ? getAnalytics(app) : null;
});

export { app, db, auth, analytics };
