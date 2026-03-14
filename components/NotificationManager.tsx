import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useAuth } from '@/context/AuthContext';
import { authService } from '@/services/authService';

// Configure how notifications are handled when the app is in the FOREGROUND
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
    }),
});

export function NotificationManager() {
    const { user } = useAuth();
    const registeredUid = useRef<string | null>(null);

    useEffect(() => {
        // Only register if this user hasn't been registered yet in this session
        if (user && registeredUid.current !== user.id) {
            registeredUid.current = user.id;
            registerForPushNotificationsAsync().then(token => {
                if (token) {
                    console.log('[NotificationManager] Push Token:', token);
                    authService.updateUser(user.id, { pushToken: token });
                } else {
                    console.warn('[NotificationManager] No push token obtained.');
                }
            });
        }

        // Listen for user tapping on a notification
        const responseListener = Notifications.addNotificationResponseReceivedListener(response => {
            console.log('[NotificationManager] User tapped notification:', response.notification.request.content);
        });

        // Listen for foreground notifications
        const receivedListener = Notifications.addNotificationReceivedListener(notification => {
            console.log('[NotificationManager] Foreground notification received:', notification.request.content);
        });

        return () => {
            responseListener.remove();
            receivedListener.remove();
        };
    }, [user]);

    return null;
}

async function registerForPushNotificationsAsync(): Promise<string | undefined> {
    // Must be a real physical device (not simulator/emulator)
    if (!Device.isDevice) {
        console.warn('[Notifications] Must use a physical device for push notifications.');
        return undefined;
    }

    // --- Android: Set up the notification channel FIRST ---
    if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
            name: 'SplitBill Notifications',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#007AFF',
            sound: 'default',
            enableVibrate: true,
            showBadge: true,
        });
    }

    // --- Request / check permissions ---
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
    }

    if (finalStatus !== 'granted') {
        console.warn('[Notifications] Permission denied. Push notifications will not work.');
        return undefined;
    }

    // --- Get project ID from EAS config ---
    const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfig?.projectId;

    if (!projectId) {
        console.error('[Notifications] No EAS projectId found in app.json → extra.eas.projectId');
        return undefined;
    }

    // --- Skip web push unless VAPID key is available ---
    if (Platform.OS === 'web') {
        const vapidKey = (Constants.expoConfig as any)?.notification?.vapidPublicKey;
        if (!vapidKey) {
            console.warn('[Notifications] VAPID key missing for web push. Skipping.');
            return undefined;
        }
        try {
            const { data } = await Notifications.getExpoPushTokenAsync({ projectId, vapidKey });
            return data;
        } catch (e) {
            console.error('[Notifications] Web push token error:', e);
            return undefined;
        }
    }

    // --- Native (Android / iOS) push token ---
    try {
        const { data: expoToken } = await Notifications.getExpoPushTokenAsync({ projectId });
        console.log('[Notifications] Expo push token obtained:', expoToken);
        return expoToken;
    } catch (e) {
        console.error('[Notifications] Failed to get Expo push token:', e);

        // Fallback: try FCM native token (Android only)
        if (Platform.OS === 'android') {
            try {
                const { data: deviceToken } = await Notifications.getDevicePushTokenAsync();
                console.warn('[Notifications] Fallback to FCM device token:', deviceToken);
                return deviceToken as string;
            } catch (e2) {
                console.error('[Notifications] FCM device token also failed:', e2);
            }
        }
        return undefined;
    }
}
