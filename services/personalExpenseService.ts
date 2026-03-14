import {
    collection,
    addDoc,
    query,
    where,
    orderBy,
    onSnapshot,
    serverTimestamp,
    deleteDoc,
    doc,
    Timestamp
} from 'firebase/firestore';
import { db } from './firebase';

export interface PersonalExpense {
    id: string;
    userId: string;
    amount: number;
    subject: string;
    type: 'SPEND' | 'GET';
    date: Timestamp;
}

const PERSONAL_EXPENSES_COLLECTION = 'personal_expenses';

export const personalExpenseService = {
    addExpense: async (userId: string, amount: number, subject: string, type: 'SPEND' | 'GET', customDate?: Date) => {
        await addDoc(collection(db, PERSONAL_EXPENSES_COLLECTION), {
            userId,
            amount,
            subject,
            type,
            date: customDate ? Timestamp.fromDate(customDate) : serverTimestamp(),
        });
    },

    deleteExpense: async (id: string) => {
        await deleteDoc(doc(db, PERSONAL_EXPENSES_COLLECTION, id));
    },

    subscribeToUserExpenses: (userId: string, callback: (expenses: PersonalExpense[]) => void, onError?: (err: any) => void) => {
        const q = query(
            collection(db, PERSONAL_EXPENSES_COLLECTION),
            where('userId', '==', userId)
        );

        return onSnapshot(q, (snapshot) => {
            const expenses = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as PersonalExpense[];

            // Sort locally to avoid needing a composite index
            const sorted = expenses.sort((a, b) => {
                const timeA = a.date?.toMillis() || 0;
                const timeB = b.date?.toMillis() || 0;
                return timeB - timeA;
            });

            callback(sorted);
        }, (error) => {
            console.error("Personal Expenses Sync Error:", error);
            if (onError) onError(error);
            else callback([]);
        });
    }
};
