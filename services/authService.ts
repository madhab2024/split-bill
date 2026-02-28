import {
    collection,
    doc,
    getDoc,
    setDoc,
    query,
    where,
    getDocs,
    updateDoc,
    serverTimestamp,
    deleteDoc
} from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { db, auth } from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { UserSchema } from './schema';

import { DEFAULT_AVATARS } from '../constants/theme';

const USER_STORAGE_KEY = '@user_identity';

// Modern curated colors for User Avatars
const AVATAR_COLORS = ['#FF9500', '#FF2D55', '#5856D6', '#007AFF', '#4CD964', '#FF3B30', '#5AC8FA'];

// Helper to prevent infinite hangs
const withTimeout = <T>(promise: Promise<T>, timeoutMs: number = 10000): Promise<T> => {
    return Promise.race([
        promise,
        new Promise<T>((_, reject) =>
            setTimeout(() => reject(new Error('Connection timeout. Please check your internet or Firebase Rules.')), timeoutMs)
        )
    ]);
};

export const authService = {
    // Generate a random high-quality color for the user
    getRandomColor: () => AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],

    // Pick a random default avatar
    getRandomDefaultAvatar: () => DEFAULT_AVATARS[Math.floor(Math.random() * DEFAULT_AVATARS.length)],

    // Check if a username is already taken
    isUsernameAvailable: async (username: string): Promise<boolean> => {
        console.log("🔍 [AuthService] Checking availability for:", username);
        try {
            const docRef = doc(db, 'users', username.toLowerCase().trim());
            const docSnap = await withTimeout(getDoc(docRef), 5000); // 5s timeout for checks
            const available = !docSnap.exists();
            console.log("🔍 [AuthService] Availability result:", available);
            return available;
        } catch (e) {
            console.error('🔍 [AuthService] Check ID error:', e);
            return true; // Assume available or let it fail later
        }
    },

    // Save new identity to both local storage and Firestore
    setUser: async (username: string, name: string, email?: string): Promise<UserSchema> => {
        const lowerUsername = username.toLowerCase().trim();

        // Create a robust user object based on the schema
        const newUser: Omit<UserSchema, 'createdAt'> = {
            id: lowerUsername,
            name: name.trim(),
            deviceId: Math.random().toString(36).substring(7), // Unique device token
            avatarColor: authService.getRandomColor(),
            avatarUrl: authService.getRandomDefaultAvatar(), // Set default avatar
            ...(email ? { email: email.trim().toLowerCase() } : {}),
        };

        console.log("📝 [AuthService] Saving user:", lowerUsername);
        // 1. Save to Firestore (The source of truth)
        await withTimeout(setDoc(doc(db, 'users', lowerUsername), {
            ...newUser,
            createdAt: serverTimestamp(),
        }), 12000);
        console.log("📝 [AuthService] User saved to Firestore.");

        // 2. Save locally for persistence
        try {
            await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
            return newUser as UserSchema;
        } catch (e) {
            console.error('Failed to set user index', e);
            throw e;
        }
    },

    getUser: async (): Promise<UserSchema | null> => {
        try {
            const data = await AsyncStorage.getItem(USER_STORAGE_KEY);
            return data ? JSON.parse(data) : null;
        } catch (e) {
            return null;
        }
    },

    // Login with existing ID
    login: async (username: string): Promise<UserSchema> => {
        console.log("🔑 [AuthService] Attempting login for:", username);
        const lowerUsername = username.toLowerCase().trim();
        const docRef = doc(db, 'users', lowerUsername);
        const docSnap = await withTimeout(getDoc(docRef), 12000);
        console.log("🔑 [AuthService] Data fetched successfully.");

        if (!docSnap.exists()) {
            console.warn("🔑 [AuthService] User not found.");
            throw new Error('User ID not found');
        }

        const userData = docSnap.data() as UserSchema;

        // Save locally for persistence
        try {
            await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(userData));
            return userData;
        } catch (e) {
            console.error('Failed to save user during login', e);
            throw e;
        }
    },

    // Search for users by unique ID
    searchUsers: async (searchTerm: string): Promise<UserSchema[]> => {
        if (!searchTerm || searchTerm.length < 2) return [];

        const q = query(
            collection(db, 'users'),
            where('id', '>=', searchTerm.toLowerCase()),
            where('id', '<=', searchTerm.toLowerCase() + '\uf8ff')
        );

        const querySnapshot = await getDocs(q);
        return querySnapshot.docs.map((doc: any) => doc.data() as UserSchema);
    },

    // Admin methods
    getAllUsers: async (): Promise<UserSchema[]> => {
        const querySnapshot = await getDocs(collection(db, 'users'));
        return querySnapshot.docs.map((doc: any) => doc.data() as UserSchema);
    },

    // Find users by their phone numbers
    findUsersByPhoneNumbers: async (phoneNumbers: string[]): Promise<UserSchema[]> => {
        if (!phoneNumbers || phoneNumbers.length === 0) return [];

        console.log("🔍 [AuthService] Searching for users by contact sync (Found in contacts:", phoneNumbers.length, ")");

        const users: UserSchema[] = [];

        // Firestore 'in' has a 30 item limit. Chunk the requests.
        const chunks = [];
        for (let i = 0; i < phoneNumbers.length; i += 30) {
            chunks.push(phoneNumbers.slice(i, i + 30));
        }

        try {
            for (const chunk of chunks) {
                const q = query(
                    collection(db, 'users'),
                    where('phoneNumber', 'in', chunk)
                );
                const querySnapshot = await getDocs(q);
                querySnapshot.docs.forEach(doc => {
                    users.push(doc.data() as UserSchema);
                });
            }
            console.log("🔍 [AuthService] Contact sync complete. Matched users:", users.length);
            return users;
        } catch (e) {
            console.error('🔍 [AuthService] Error matching contacts:', e);
            return [];
        }
    },

    deleteUser: async (userId: string): Promise<void> => {
        await deleteDoc(doc(db, 'users', userId));
    },

    // Update user profile info
    updateUser: async (userId: string, updates: Partial<UserSchema>): Promise<void> => {
        const docRef = doc(db, 'users', userId);
        await updateDoc(docRef, updates);

        // Update local storage too if the updated user is the current user
        const data = await AsyncStorage.getItem(USER_STORAGE_KEY);
        if (data) {
            const currentLocal = JSON.parse(data) as UserSchema;
            if (currentLocal.id === userId) {
                const updated = { ...currentLocal, ...updates };
                await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updated));
            }
        }
    },

    logout: async (): Promise<void> => {
        console.log("🚪 [AuthService] Starting logout process...");
        try {
            // 1. Clear local storage first (Priority)
            await AsyncStorage.removeItem(USER_STORAGE_KEY);
            console.log("🚪 [AuthService] Local identity cleared from storage.");

            // 2. Sign out from Firebase Auth
            // We wrap in try-catch because if they weren't signed in, this might error
            try {
                console.log("🚪 [AuthService] Signing out from Firebase...");
                await withTimeout(signOut(auth), 3000);
                console.log("🚪 [AuthService] Firebase sign-out successful.");
            } catch (firebaseError) {
                console.warn("🚪 [AuthService] Firebase sign-out skipped or timed out (not critical):", firebaseError);
            }
        } catch (e) {
            console.error('🚪 [AuthService] Critical logout error:', e);
        }
        console.log("🚪 [AuthService] Logout process complete.");
    }
}
