import {
    collection,
    addDoc,
    query,
    orderBy,
    onSnapshot,
    serverTimestamp,
    doc,
    updateDoc,
    deleteDoc
} from 'firebase/firestore';
import { db } from './firebase';
import { HelpMessageSchema } from './schema';

export const helpService = {
    // Send a new help message
    sendMessage: async (contactInfo: string, message: string, userId?: string): Promise<void> => {
        await addDoc(collection(db, 'help_messages'), {
            userId: userId || null,
            contactInfo: contactInfo.trim(),
            message: message.trim(),
            status: 'PENDING',
            createdAt: serverTimestamp(),
        });
    },

    // Subscribe to help messages (for admin only)
    subscribeToMessages: (callback: (messages: HelpMessageSchema[]) => void) => {
        const q = query(collection(db, 'help_messages'), orderBy('createdAt', 'desc'));
        return onSnapshot(q, (snapshot) => {
            const messages = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            } as HelpMessageSchema));
            callback(messages);
        });
    },

    // Mark as resolved
    resolveMessage: async (id: string): Promise<void> => {
        const docRef = doc(db, 'help_messages', id);
        await updateDoc(docRef, { status: 'RESOLVED' });
    },

    // Delete message
    deleteMessage: async (id: string): Promise<void> => {
        await deleteDoc(doc(db, 'help_messages', id));
    },

    // Send a structured help request from profile
    sendHelpRequest: async (userId: string, name: string, message: string): Promise<void> => {
        await addDoc(collection(db, 'help_messages'), {
            userId,
            userName: name,
            message: message.trim(),
            status: 'PENDING',
            createdAt: serverTimestamp(),
        });
    }
};
