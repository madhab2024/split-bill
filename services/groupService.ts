import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    onSnapshot,
    query,
    orderBy,
    serverTimestamp,
    Timestamp,
    where
} from 'firebase/firestore';
import { db } from './firebase';

export interface GroupMember {
    id: string;
    name: string;
}

export interface Group {
    id: string;
    name: string;
    description?: string;
    billAmount: string;
    numPeople: string;
    createdBy: string;
    canMembersInvite?: boolean; // WhatsApp-like permission
    members: GroupMember[];
    exitedMembers?: string[]; // IDs of users who left
    groupIconUrl?: string; // Optional Cloudinary URL
    createdAt?: Timestamp;
}

const GROUPS_COLLECTION = 'groups';

export const groupService = {
    // Create a new group with identity
    createGroup: async (name: string, userId: string, userName: string, description: string = '', groupIconUrl?: string): Promise<string> => {
        const docRef = await addDoc(collection(db, GROUPS_COLLECTION), {
            name,
            description,
            billAmount: '',
            numPeople: '2',
            createdBy: userId,
            canMembersInvite: false, // Default: only creator can invite
            members: [{ id: userId, name: userName }], // Creator is the first member
            exitedMembers: [],
            groupIconUrl: groupIconUrl || null,
            createdAt: serverTimestamp(),
        });
        return docRef.id;
    },

    // Update an existing group
    updateGroup: async (id: string, updates: Partial<Omit<Group, 'id' | 'createdAt'>>) => {
        const docRef = doc(db, GROUPS_COLLECTION, id);
        await updateDoc(docRef, updates);
    },

    // Exit a group
    exitGroup: async (groupId: string, userId: string, newCreatorId?: string) => {
        const docRef = doc(db, GROUPS_COLLECTION, groupId);
        const { getDoc } = await import('firebase/firestore');
        const snapshot = await getDoc(docRef);

        if (!snapshot.exists()) return;

        const groupData = snapshot.data() as Group;
        const members = groupData.members || [];
        const exitedMembers = groupData.exitedMembers || [];

        const updatedMembers = members.filter(m => m.id !== userId);
        if (!exitedMembers.includes(userId)) {
            exitedMembers.push(userId);
        }

        const updates: Partial<Group> = {
            members: updatedMembers,
            exitedMembers: exitedMembers
        };

        // If creator is leaving, we must shift power
        if (groupData.createdBy === userId) {
            if (updatedMembers.length > 0) {
                // If specific new creator provided, use it, else pick the first one
                const finalNewCreatorId = newCreatorId || updatedMembers[0].id;
                updates.createdBy = finalNewCreatorId;
            } else {
                // Last person left, maybe group should be deleted? 
                // For now, keep it with old creator id in metadata but no active members.
            }
        }

        await updateDoc(docRef, updates);
    },

    // Remove user from exited members list (Delete exited grp)
    removeFromExitedMembers: async (groupId: string, userId: string) => {
        const docRef = doc(db, GROUPS_COLLECTION, groupId);
        const { getDoc } = await import('firebase/firestore');
        const snapshot = await getDoc(docRef);

        if (!snapshot.exists()) return;

        const groupData = snapshot.data() as Group;
        const exitedMembers = (groupData.exitedMembers || []).filter(id => id !== userId);

        await updateDoc(docRef, {
            exitedMembers: exitedMembers
        });
    },

    // Delete a group
    deleteGroup: async (id: string) => {
        const docRef = doc(db, GROUPS_COLLECTION, id);
        await deleteDoc(docRef);
    },

    // Listen for groups where the user is a member
    subscribeToUserGroups: (userId: string, callback: (groups: Group[]) => void) => {
        const q = query(collection(db, GROUPS_COLLECTION), orderBy('createdAt', 'desc'));

        return onSnapshot(q, (snapshot) => {
            const groups = snapshot.docs
                .map((doc) => ({
                    id: doc.id,
                    ...(doc.data() as Omit<Group, 'id'>),
                }))
                .filter(g => g.members?.some(m => m.id === userId)) as Group[];

            callback(groups);
        });
    },

    // Listen for groups where the user has exited
    subscribeToExitedGroups: (userId: string, callback: (groups: Group[]) => void) => {
        const q = query(collection(db, GROUPS_COLLECTION), orderBy('createdAt', 'desc'));

        return onSnapshot(q, (snapshot) => {
            const groups = snapshot.docs
                .map((doc) => ({
                    id: doc.id,
                    ...(doc.data() as Omit<Group, 'id'>),
                }))
                .filter(g => g.exitedMembers?.includes(userId)) as Group[];

            callback(groups);
        });
    },

    // Join a group using an ID
    joinGroup: async (groupId: string, userId: string, userName: string) => {
        const docRef = doc(db, GROUPS_COLLECTION, groupId);

        // Use a transaction or simple check to avoid duplicates
        // For simplicity here, we'll use local check-then-update logic
        // but normally arrayUnion handles duplicates for simple values.
        // Since we store objects, we fetch first.
        const snapshot = await (await import('firebase/firestore')).getDoc(docRef);
        if (!snapshot.exists()) throw new Error('Group not found');

        const groupData = snapshot.data() as Group;
        const members = groupData.members || [];
        const exitedMembers = groupData.exitedMembers || [];

        // If user was an exited member, remove them from that list
        const updatedExitedMembers = exitedMembers.filter(id => id !== userId);

        if (!members.find(m => m.id === userId)) {
            await updateDoc(docRef, {
                members: [...members, { id: userId, name: userName }],
                exitedMembers: updatedExitedMembers
            });
        }
    }
};
