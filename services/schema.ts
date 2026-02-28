import { Timestamp } from 'firebase/firestore';

/**
 * User Schema
 * Collection: 'users'
 * Document ID: unique_userid (username)
 */
export interface UserSchema {
    id: string;        // unique_userid (lowercase, e.g., 'rahul_99')
    name: string;      // Display name (e.g., 'Rahul')
    deviceId: string;  // Unique ID for the physical device
    avatarColor: string; // Background color for the avatar icon
    avatarUrl?: string; // Optional Cloudinary URL
    pushToken?: string; // Expo push token
    upiId?: string;    // UPI ID for payments (e.g., 'username@bank')
    phoneNumber?: string; // Optional phone number for contact discovery
    email?: string;    // Optional email for welcome email & communication
    createdAt: Timestamp;
}

/**
 * Group Member Schema
 * Stored inside Group.members array
 */
export interface GroupMemberSchema {
    id: string;   // user's unique_userid
    name: string; // user's name at the time of joining
}

/**
 * Group Schema
 * Collection: 'groups'
 */
export interface GroupSchema {
    id: string;
    name: string;
    billAmount: string;
    createdBy: string;    // unique_userid of creator
    members: GroupMemberSchema[];
    groupIconUrl?: string; // Optional Cloudinary URL for group logo
    createdAt: Timestamp;
}

/**
 * Notification Schema
 * Collection: 'notifications'
 */
export interface NotificationSchema {
    id: string;
    type: 'GROUP_INVITE' | 'EXPENSE_ADDED' | 'EXPENSE_DISPUTED' | 'EXPENSE_SETTLED' | 'EXPENSE_UPDATED';
    fromId: string;    // unique_userid of sender
    fromName: string;  // name of sender
    toId: string;      // unique_userid of recipient
    groupId: string;   // ID of group to join
    groupName: string; // Name of group
    amount?: string;   // For expense notifications
    subject?: string;  // For expense notifications
    expenseId?: string; // Reference to the expense
    status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'UNREAD' | 'READ';
    createdAt: Timestamp;
}

/**
 * Expense Schema
 * Collection: 'expenses'
 */
export interface ExpenseSchema {
    id: string;
    groupId: string;
    paidById: string;    // User who paid
    paidByName: string;
    owedById: string;    // User who owes
    owedByName: string;
    amount: string;
    subject: string;
    status: 'PENDING' | 'DISPUTED' | 'SETTLED' | 'CONFIRMED';
    disputeMessage?: string;
    visibility: 'PUBLIC' | 'PRIVATE';
    createdAt: Timestamp;
}

/**
 * Help Message Schema
 * Collection: 'help_messages'
 */
export interface HelpMessageSchema {
    id: string;
    userId?: string;     // If logged in
    contactInfo: string; // User's email or identifier
    message: string;
    status: 'PENDING' | 'RESOLVED';
    createdAt: Timestamp;
}
