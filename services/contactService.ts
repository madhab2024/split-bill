import * as Contacts from 'expo-contacts';
import { Platform } from 'react-native';
import { authService } from './authService';
import { UserSchema } from './schema';

export const contactService = {
    /**
     * Check if contact permissions are already granted
     */
    getPermissionsStatus: async () => {
        if (Platform.OS === 'web') return { status: 'denied' };
        return await Contacts.getPermissionsAsync();
    },

    /**
     * Request permissions and fetch mobile contacts
     * Returns a list of formatted phone numbers
     */
    getMobileContacts: async (): Promise<{ name: string, phoneNumber: string }[]> => {
        if (Platform.OS === 'web') return [];

        try {
            const { status } = await Contacts.requestPermissionsAsync();
            if (status !== 'granted') {
                console.warn("📂 [ContactService] Permission denied.");
                return [];
            }

            const { data } = await Contacts.getContactsAsync({
                fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
            });

            const formattedContacts: { name: string, phoneNumber: string }[] = [];

            data.forEach(contact => {
                if (contact.phoneNumbers) {
                    contact.phoneNumbers.forEach(phone => {
                        if (phone.number) {
                            // Normalize phone number (remove spaces, dashes, etc.)
                            const cleaned = contactService.normalizePhoneNumber(phone.number);
                            if (cleaned) {
                                formattedContacts.push({
                                    name: contact.name || 'Unknown',
                                    phoneNumber: cleaned
                                });
                            }
                        }
                    });
                }
            });

            return formattedContacts;
        } catch (e) {
            console.error("📂 [ContactService] Error fetching contacts:", e);
            return [];
        }
    },

    /**
     * Normalize phone number for consistent matching
     * e.g. "+91 98765-43210" -> "9876543210" or keep with country code
     */
    normalizePhoneNumber: (phone: string): string => {
        // Remove all non-numeric characters except +
        let cleaned = phone.replace(/[^\d+]/g, '');

        // If it starts with country code (like +91), we might want to standardize it.
        // For now, let's keep it simple: remove all non-digits for local matching, 
        // OR keep the last 10 digits for common mobile numbers.

        // Strategy: Keep only the last 10 digits to match even if one has +91 and other doesn't
        if (cleaned.length >= 10) {
            return cleaned.slice(-10);
        }

        return cleaned;
    },

    /**
     * Sync contacts with registered users
     * Returns a list of UserSchema objects that match the user's contacts
     */
    syncContacts: async (): Promise<UserSchema[]> => {
        const contacts = await contactService.getMobileContacts();
        if (contacts.length === 0) return [];

        // Extract unique phone numbers
        const phoneNumbers = Array.from(new Set(contacts.map(c => c.phoneNumber)));

        // Find registered users in our database
        const matchedUsers = await authService.findUsersByPhoneNumbers(phoneNumbers);

        // Map the original contact names from the phone to the matched users for better UX
        // (Optional: User might prefer their own saved name for the contact)
        const enrichedUsers = matchedUsers.map(user => {
            const originalContact = contacts.find(c => c.phoneNumber === user.phoneNumber);
            return {
                ...user,
                name: originalContact ? originalContact.name : user.name
            };
        });

        return enrichedUsers;
    }
};
