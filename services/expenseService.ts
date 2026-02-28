import {
    collection,
    addDoc,
    updateDoc,
    doc,
    onSnapshot,
    query,
    where,
    orderBy,
    serverTimestamp,
    Timestamp,
    deleteDoc
} from 'firebase/firestore';
import { db } from './firebase';
import { ExpenseSchema } from './schema';
import { notificationService } from './notificationService';

const EXPENSES_COLLECTION = 'expenses';

export const expenseService = {
    // Add a new expense
    addExpense: async (
        groupId: string,
        groupName: string,
        paidById: string,
        paidByName: string,
        owedById: string,
        owedByName: string,
        amount: string,
        subject: string,
        visibility: 'PUBLIC' | 'PRIVATE' = 'PUBLIC'
    ) => {
        const docRef = await addDoc(collection(db, EXPENSES_COLLECTION), {
            groupId,
            paidById,
            paidByName,
            owedById,
            owedByName,
            amount,
            subject,
            visibility,
            status: 'PENDING',
            createdAt: serverTimestamp(),
        });

        // Send notification to the person who owes
        await notificationService.sendExpenseNotification(
            paidById,
            paidByName,
            owedById,
            groupId,
            groupName,
            amount,
            subject,
            docRef.id
        );

        return docRef.id;
    },

    // Suggest a change for an expense
    disputeExpense: async (expenseId: string, message: string) => {
        const docRef = doc(db, EXPENSES_COLLECTION, expenseId);
        const { getDoc } = await import('firebase/firestore');
        const snap = await getDoc(docRef);

        if (snap.exists()) {
            const data = snap.data() as ExpenseSchema;
            await updateDoc(docRef, {
                status: 'DISPUTED',
                disputeMessage: message
            });

            // Notify the person who paid (the receiver of money)
            await notificationService.sendDisputeNotification(
                data.owedById,
                data.owedByName,
                data.paidById,
                data.groupId,
                'Group', // Could fetch real name if needed
                data.subject,
                message,
                expenseId
            );
        }
    },

    // Payer marks as settled (paid)
    settleExpense: async (expenseId: string) => {
        const docRef = doc(db, EXPENSES_COLLECTION, expenseId);
        const { getDoc } = await import('firebase/firestore');
        const snap = await getDoc(docRef);

        if (snap.exists()) {
            const data = snap.data() as ExpenseSchema;
            await updateDoc(docRef, { status: 'SETTLED' });

            // Notify the person who paid (the receiver of money)
            await notificationService.sendSettledNotification(
                data.owedById,
                data.owedByName,
                data.paidById,
                data.groupId,
                'Group',
                data.subject,
                data.amount,
                expenseId
            );
        }
    },

    // Confirm that an expense has been paid/seen
    confirmExpense: async (expenseId: string) => {
        const docRef = doc(db, EXPENSES_COLLECTION, expenseId);

        // Fetch the expense first to get details for personal tracking
        const { getDoc } = await import('firebase/firestore');
        const snap = await getDoc(docRef);

        if (snap.exists()) {
            const data = snap.data() as ExpenseSchema;
            const amountNum = parseFloat(data.amount);

            // Import personalExpenseService
            const { personalExpenseService } = await import('./personalExpenseService');

            // Receiver (paidById) gets money
            await personalExpenseService.addExpense(data.paidById, amountNum, `Received: ${data.subject}`, 'GET');

            // Payer (owedById) spends money
            await personalExpenseService.addExpense(data.owedById, amountNum, `Paid: ${data.subject}`, 'SPEND');
        }

        await updateDoc(docRef, {
            status: 'CONFIRMED'
        });
    },

    // Update an existing expense
    updateExpense: async (expenseId: string, amount: string, subject: string) => {
        const docRef = doc(db, EXPENSES_COLLECTION, expenseId);
        await updateDoc(docRef, {
            amount,
            subject,
            status: 'PENDING', // Reset to pending after edit
            disputeMessage: null // Clear dispute message
        });

        // Notify the person who owes that the expense was updated
        const { getDoc } = await import('firebase/firestore');
        const snap = await getDoc(docRef);
        if (snap.exists()) {
            const data = snap.data() as ExpenseSchema;
            await notificationService.sendUpdateNotification(
                data.paidById,
                data.paidByName,
                data.owedById,
                data.groupId,
                'Group', // Could fetch real name if needed
                subject,
                amount,
                expenseId
            );
        }
    },

    // Delete an expense
    deleteExpense: async (expenseId: string) => {
        await deleteDoc(doc(db, EXPENSES_COLLECTION, expenseId));
    },

    // Subscribe to expenses in a group with privacy filtering
    subscribeToGroupExpenses: (groupId: string, currentUserId: string, callback: (expenses: ExpenseSchema[]) => void) => {
        const q = query(
            collection(db, EXPENSES_COLLECTION),
            where('groupId', '==', groupId)
        );

        return onSnapshot(q, (snapshot) => {
            const expensesList = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as ExpenseSchema[];

            // Privacy Filter: 
            // 1. Show if Public (Equal Split)
            // 2. Show if Private but user is either PaidBy or OwedBy
            const filtered = expensesList.filter(e =>
                e.visibility === 'PUBLIC' ||
                e.paidById === currentUserId ||
                e.owedById === currentUserId
            );

            // Sort locally
            const sorted = filtered.sort((a, b) => {
                const timeA = a.createdAt?.toMillis() || 0;
                const timeB = b.createdAt?.toMillis() || 0;
                return timeB - timeA;
            });

            callback(sorted);
        }, (error) => {
            console.error("Expenses Sync Error:", error);
        });
    },

    // Get unconfirmed expenses for a specific user within a group
    getSummaryForUser: (expenses: ExpenseSchema[], userId: string) => {
        const toReceive = expenses
            .filter(e => e.paidById === userId && e.status !== 'CONFIRMED')
            .reduce((sum, e) => sum + parseFloat(e.amount), 0);

        const toPay = expenses
            .filter(e => e.owedById === userId && e.status !== 'CONFIRMED')
            .reduce((sum, e) => sum + parseFloat(e.amount), 0);

        return { toReceive, toPay };
    },

    /**
     * Calculate net balances between current user and other members
     * Returns a map of memberId -> amount (Positive = they owe you, Negative = you owe them)
     */
    getMemberBalances: (expenses: ExpenseSchema[], userId: string) => {
        const balances: { [memberId: string]: { amount: number, name: string } } = {};

        expenses.forEach(e => {
            if (e.status === 'CONFIRMED') return;

            const amount = parseFloat(e.amount);
            if (e.paidById === userId) {
                // Others owe you
                if (!balances[e.owedById]) balances[e.owedById] = { amount: 0, name: e.owedByName };
                balances[e.owedById].amount += amount;
            } else if (e.owedById === userId) {
                // You owe others
                if (!balances[e.paidById]) balances[e.paidById] = { amount: 0, name: e.paidByName };
                balances[e.paidById].amount -= amount;
            }
        });

        return balances;
    },

    // Subscribe to all expenses involving a specific user (either as payer or ower)
    subscribeToUserExpenses: (userId: string, callback: (expenses: ExpenseSchema[]) => void) => {
        // Since Firestore doesn't support 'OR' queries on different fields easily without complex setups,
        // we can query all expenses. For a small app, this is fine. 
        // Better: Query paidById == userId AND owedById == userId separately if needed.
        const q = query(
            collection(db, EXPENSES_COLLECTION)
        );

        return onSnapshot(q, (snapshot) => {
            const expenses = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as ExpenseSchema[];

            // Filter for user
            const userExpenses = expenses.filter(e => e.paidById === userId || e.owedById === userId);
            callback(userExpenses);
        });
    },

    // Check if user has pending/disputed expenses in a group
    hasPendingExpensesInGroup: async (groupId: string, userId: string) => {
        const { getDocs, query, collection, where } = await import('firebase/firestore');
        const q = query(
            collection(db, EXPENSES_COLLECTION),
            where('groupId', '==', groupId)
        );

        const snap = await getDocs(q);
        const expenses = snap.docs.map(doc => doc.data() as ExpenseSchema);

        return expenses.some(e =>
            (e.paidById === userId || e.owedById === userId) &&
            (e.status === 'PENDING' || e.status === 'SETTLED' || e.status === 'DISPUTED')
        );
    }
};
