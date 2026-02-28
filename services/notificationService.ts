import {
    collection,
    addDoc,
    updateDoc,
    doc,
    onSnapshot,
    query,
    where,
    getDocs,
    orderBy,
    serverTimestamp,
    Timestamp
} from 'firebase/firestore';
import { db } from './firebase';
import { getDoc } from 'firebase/firestore';

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

export interface Notification {
    id: string;
    type: 'GROUP_INVITE' | 'EXPENSE_ADDED' | 'EXPENSE_DISPUTED' | 'EXPENSE_SETTLED' | 'EXPENSE_UPDATED' | 'SYSTEM_BROADCAST';
    fromId: string;
    fromName: string;
    toId: string;
    groupId?: string;
    groupName?: string;
    amount?: string;
    subject?: string;
    expenseId?: string;
    disputeMessage?: string;
    status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'UNREAD' | 'READ';
    createdAt: Timestamp;
}

const NOTIFICATIONS_COLLECTION = 'notifications';

export const notificationService = {
    // Send a broadcast notification to all users
    sendBroadcastNotification: async (fromId: string, fromName: string, title: string, body: string) => {
        const { authService } = await import('./authService');
        const allUsers = await authService.getAllUsers();

        const pushTokens: string[] = [];

        // Add in-app notifications for all users
        for (const user of allUsers) {
            await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
                type: 'SYSTEM_BROADCAST',
                fromId,
                fromName,
                toId: user.id,
                subject: title,
                disputeMessage: body, // Reuse field for message body
                status: 'UNREAD',
                createdAt: serverTimestamp(),
            });

            if (user.pushToken) {
                pushTokens.push(user.pushToken);
            }
        }

        // Send push notifications in batches of 100 (Expo limit)
        if (pushTokens.length > 0) {
            for (let i = 0; i < pushTokens.length; i += 100) {
                const batch = pushTokens.slice(i, i + 100);
                const message = {
                    to: batch,
                    sound: 'default',
                    title,
                    body,
                    priority: 'high',
                };

                await fetch(EXPO_PUSH_ENDPOINT, {
                    method: 'POST',
                    headers: {
                        Accept: 'application/json',
                        'Accept-encoding': 'gzip, deflate',
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(message),
                });
            }
        }
    },

    // Send an invite to another user
    sendInvite: async (fromId: string, fromName: string, toId: string, groupId: string, groupName: string) => {
        await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
            type: 'GROUP_INVITE',
            fromId,
            fromName,
            toId,
            groupId,
            groupName,
            status: 'PENDING',
            createdAt: serverTimestamp(),
        });

        // Trigger real push notification
        await notificationService.sendPushNotification(
            toId,
            'New Group Invite! 🤝',
            `${fromName} invited you to join "${groupName}"`
        );
    },

    // Send notification for a new expense
    sendExpenseNotification: async (
        fromId: string,
        fromName: string,
        toId: string,
        groupId: string,
        groupName: string,
        amount: string,
        subject: string,
        expenseId: string
    ) => {
        await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
            type: 'EXPENSE_ADDED',
            fromId,
            fromName,
            toId,
            groupId,
            groupName,
            amount,
            subject,
            expenseId,
            status: 'UNREAD',
            createdAt: serverTimestamp(),
        });

        // Trigger real push notification
        await notificationService.sendPushNotification(
            toId,
            'New Expense Added! 💸',
            `${fromName} added ₹${amount} for "${subject}" in ${groupName}`
        );
    },

    // Notify sender that expense is disputed
    sendDisputeNotification: async (fromId: string, fromName: string, toId: string, groupId: string, groupName: string, subject: string, message: string, expenseId: string) => {
        await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
            type: 'EXPENSE_DISPUTED',
            fromId,
            fromName,
            toId,
            groupId,
            groupName,
            subject,
            disputeMessage: message,
            expenseId,
            status: 'UNREAD',
            createdAt: serverTimestamp(),
        });
        await notificationService.sendPushNotification(toId, 'Expense Disputed! ⚠️', `${fromName} suggested a change for "${subject}" in ${groupName}`);
    },

    // Notify sender that expense is marked as paid
    sendSettledNotification: async (fromId: string, fromName: string, toId: string, groupId: string, groupName: string, subject: string, amount: string, expenseId: string) => {
        await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
            type: 'EXPENSE_SETTLED',
            fromId,
            fromName,
            toId,
            groupId,
            groupName,
            subject,
            amount,
            expenseId,
            status: 'UNREAD',
            createdAt: serverTimestamp(),
        });
        await notificationService.sendPushNotification(toId, 'Payment Settled! 💰', `${fromName} marked ₹${amount} as paid for "${subject}"`);
    },

    // Notify ower that dispute was reviewed
    sendUpdateNotification: async (fromId: string, fromName: string, toId: string, groupId: string, groupName: string, subject: string, amount: string, expenseId: string) => {
        await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
            type: 'EXPENSE_UPDATED',
            fromId,
            fromName,
            toId,
            groupId,
            groupName,
            subject,
            amount,
            expenseId,
            status: 'UNREAD',
            createdAt: serverTimestamp(),
        });
        await notificationService.sendPushNotification(toId, 'Expense Updated! ✨', `${fromName} reviewed your dispute for "${subject}". Check and Pay.`);
    },

    // Respond to an invite or mark expense notif as read
    updateNotificationStatus: async (notifId: string, status: 'ACCEPTED' | 'REJECTED' | 'READ') => {
        const docRef = doc(db, NOTIFICATIONS_COLLECTION, notifId);
        await updateDoc(docRef, { status });
    },

    // Subscribe to user notifications
    subscribeToNotifications: (userId: string, callback: (notifs: Notification[]) => void, onError?: (err: any) => void) => {
        const q = query(
            collection(db, NOTIFICATIONS_COLLECTION),
            where('toId', '==', userId)
        );

        return onSnapshot(q, (snapshot) => {
            const notifs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as Notification[];

            // Sort locally to avoid needing a composite index
            const sortedNotifs = notifs.sort((a, b) => {
                const timeA = a.createdAt?.toMillis() || 0;
                const timeB = b.createdAt?.toMillis() || 0;
                return timeB - timeA;
            });

            // Return only pending or unread
            callback(sortedNotifs.filter(n => n.status === 'PENDING' || n.status === 'UNREAD'));
        }, (error) => {
            console.error("Notifications Sync Error:", error);
            if (onError) onError(error);
        });
    },

    // Get all notifications for a user (history)
    getNotifications: async (userId: string): Promise<Notification[]> => {
        const q = query(
            collection(db, NOTIFICATIONS_COLLECTION),
            where('toId', '==', userId)
        );
        const snap = await getDocs(q);
        return snap.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        })) as Notification[];
    },

    // Send a real push notification via Expo
    sendPushNotification: async (toUserId: string, title: string, body: string) => {
        try {
            // 1. Fetch recipient's push token from Firestore
            const userDoc = await getDoc(doc(db, 'users', toUserId));
            if (!userDoc.exists()) return;

            const userData = userDoc.data();
            const pushToken = userData?.pushToken;

            if (!pushToken) {
                console.log(`User ${toUserId} has no push token registered.`);
                return;
            }

            // 2. Send request to Expo Push Service
            const message = {
                to: pushToken,
                sound: 'default',
                title,
                body,
                data: { someData: 'goes here' },
                priority: 'high',
            };

            const res = await fetch(EXPO_PUSH_ENDPOINT, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Accept-encoding': 'gzip, deflate',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(message),
            });

            const result = await res.json();
            console.log('Push Result:', result);
        } catch (error) {
            console.error('Failed to send push notification:', error);
        }
    }
};
