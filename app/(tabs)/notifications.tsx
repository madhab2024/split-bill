import React, { useState, useEffect } from 'react';
import {
    StyleSheet,
    View,
    TouchableOpacity,
    ScrollView,
    ActivityIndicator,
    Platform,
    Dimensions,
    Alert,
    Modal,
    TextInput,
    Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import * as Haptics from 'expo-haptics';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useToast } from '@/components/ui/toast';
import { authService } from '@/services/authService';
import * as Linking from 'expo-linking';
import { UserSchema } from '@/services/schema';
import { notificationService, Notification } from '@/services/notificationService';
import { groupService } from '@/services/groupService';
import { expenseService } from '@/services/expenseService';

export default function NotificationsScreen() {
    const [currentUser, setCurrentUser] = useState<UserSchema | null>(null);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDisputeVisible, setIsDisputeVisible] = useState(false);
    const [disputeMsg, setDisputeMsg] = useState('');
    const [activeNotif, setActiveNotif] = useState<Notification | null>(null);
    const [isProcessingInvite, setIsProcessingInvite] = useState<string | null>(null);
    const [isSendingDispute, setIsSendingDispute] = useState(false);
    const [isSettling, setIsSettling] = useState<string | null>(null);
    const [isConfirming, setIsConfirming] = useState<string | null>(null);
    const [isReviewing, setIsReviewing] = useState<string | null>(null);

    const colorScheme = useColorScheme();
    const isDark = colorScheme === 'dark';
    const { showToast } = useToast();
    const [senderProfiles, setSenderProfiles] = useState<Record<string, UserSchema>>({});

    useEffect(() => {
        loadUser();
    }, []);

    const loadUser = async () => {
        const user = await authService.getUser();
        if (user) {
            setCurrentUser(user);
        } else {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        if (!currentUser) return;

        const unsubscribe = notificationService.subscribeToNotifications(currentUser.id, (fetched) => {
            setNotifications(fetched);
            setIsLoading(false);

            // Fetch sender profiles not yet in cache
            const senderIds = [...new Set(fetched.map(n => n.fromId))];
            const toFetch = senderIds.filter(id => !senderProfiles[id]);
            if (toFetch.length > 0) {
                Promise.all(toFetch.map(id => authService.login(id).catch(() => null)))
                    .then(profiles => {
                        const map: Record<string, UserSchema> = {};
                        profiles.forEach(p => { if (p) map[p.id] = p; });
                        setSenderProfiles(prev => ({ ...prev, ...map }));
                    });
            }
        });

        return () => unsubscribe();
    }, [currentUser]);

    const handleInvite = async (notif: Notification, status: 'ACCEPTED' | 'REJECTED') => {
        if (!currentUser) return;

        try {
            setIsProcessingInvite(notif.id);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

            if (status === 'ACCEPTED') {
                await groupService.joinGroup(notif.groupId, currentUser.id, currentUser.name);
                showToast(`Joined "${notif.groupName}"`, 'success');
            }

            await notificationService.updateNotificationStatus(notif.id, status);
        } catch (e) {
            showToast('Failed to process request', 'error');
        } finally {
            setIsProcessingInvite(null);
        }
    };

    const handleDispute = async () => {
        if (!activeNotif || !activeNotif.expenseId || !disputeMsg.trim()) return;
        try {
            setIsSendingDispute(true);
            await expenseService.disputeExpense(activeNotif.expenseId, disputeMsg.trim());
            await notificationService.updateNotificationStatus(activeNotif.id, 'READ');
            setIsDisputeVisible(false);
            setDisputeMsg('');
            showToast('Dispute sent!', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to send dispute', 'error');
        } finally {
            setIsSendingDispute(false);
        }
    };

    const handlePayNow = async (notif: Notification) => {
        if (!notif.expenseId || !notif.fromId) return;

        try {
            setIsSettling(notif.id);
            // Fetch payee's UPI ID
            const payeeResults = await authService.searchUsers(notif.fromId);
            const payee = payeeResults.find(u => u.id === notif.fromId);
            const upiId = payee?.upiId;

            if (!upiId) {
                Alert.alert('UPI ID Missing', `${notif.fromName} hasn't added their UPI ID yet. You can still mark as paid after paying manually.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Mark Paid', onPress: () => settlePayment(notif) }
                ]);
                return;
            }

            // Open UPI
            const url = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(notif.fromName)}&am=${notif.amount}&cu=INR&tn=${encodeURIComponent(notif.subject || 'Split Bill')}`;
            const canOpen = await Linking.canOpenURL(url);

            if (canOpen) {
                await Linking.openURL(url);
                setTimeout(() => {
                    Alert.alert('Payment Done?', 'If you completed the payment in the UPI app, mark it as paid now.', [
                        { text: 'Not Yet', style: 'cancel' },
                        { text: 'Yes, Mark Paid', onPress: () => settlePayment(notif) }
                    ]);
                }, 1500);
            } else {
                Alert.alert('No UPI Apps', 'Could not open UPI apps. Please pay manually and mark as paid.', [
                    { text: 'OK', onPress: () => settlePayment(notif) }
                ]);
            }
        } catch (e) {
            showToast('Payment launch failed', 'error');
        } finally {
            setIsSettling(null);
        }
    };

    const settlePayment = async (notif: Notification) => {
        if (!notif.expenseId) return;
        try {
            setIsSettling(notif.id);
            await expenseService.settleExpense(notif.expenseId);
            await notificationService.updateNotificationStatus(notif.id, 'READ');
            showToast('Marked as Paid! Waiting for receiver...', 'success');
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        } catch (e) {
            showToast('Failed to update status', 'error');
        } finally {
            setIsSettling(null);
        }
    };

    const handleConfirmReceipt = async (notif: Notification) => {
        if (!notif.expenseId) return;
        try {
            setIsConfirming(notif.id);
            await expenseService.confirmExpense(notif.expenseId);
            await notificationService.updateNotificationStatus(notif.id, 'READ');
            showToast('Payment Confirmed!', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to confirm receipt', 'error');
        } finally {
            setIsConfirming(null);
        }
    };

    const handleReviewDispute = (notif: Notification) => {
        Alert.alert(
            'Review Dispute',
            `${notif.fromName} says: "${notif.disputeMessage}"\n\nPlease update the bill or confirm it's correct.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Confirm & Resend',
                    onPress: async () => {
                        try {
                            setIsReviewing(notif.id);
                            await notificationService.sendUpdateNotification(
                                currentUser?.id!,
                                currentUser?.name!,
                                notif.fromId,
                                notif.groupId,
                                notif.groupName,
                                notif.subject!,
                                notif.amount!,
                                notif.expenseId!
                            );
                            await notificationService.updateNotificationStatus(notif.id, 'READ');
                            showToast('Sent back for review!', 'success');
                        } catch (e) {
                            showToast('Failed to resend', 'error');
                        } finally {
                            setIsReviewing(null);
                        }
                    }
                }
            ]
        );
    };

    if (isLoading) {
        return (
            <View style={[styles.container, { backgroundColor: isDark ? '#000' : '#F8F9FA', justifyContent: 'center' }]}>
                <ActivityIndicator size="large" color="#007AFF" />
            </View>
        );
    }

    if (!currentUser) {
        return (
            <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0A0F1F' : '#FFF' }]}>
                <View style={styles.emptyState}>
                    <IconSymbol name="person.crop.circle.badge.exclamationmark" size={60} color="#007AFF" />
                    <ThemedText style={styles.emptyTitle}>Please sign in first</ThemedText>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0A0F1F' : '#FFF' }]}>
            <View style={[styles.header, { backgroundColor: isDark ? '#0A0F1F' : '#F0F2F5' }]}>
                <ThemedText type="title" style={[styles.title, { color: isDark ? '#FFF' : '#0A0F1F' }]}>Alerts</ThemedText>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {notifications.length === 0 ? (
                    <View style={styles.emptyState}>
                        <View style={[styles.iconCircle, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF' }]}>
                            <IconSymbol name="bell.slash.fill" size={40} color={isDark ? '#3A3A3C' : '#C7C7CC'} />
                        </View>
                        <ThemedText style={styles.emptyTitle}>All Clear!</ThemedText>
                        <ThemedText style={styles.emptySubtitle}>No pending alerts right now.</ThemedText>
                    </View>
                ) : (
                    notifications.map((notif) => (
                        <View key={notif.id} style={[styles.notifCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF' }]}>
                            {notif.type === 'GROUP_INVITE' ? (
                                <>
                                    <View style={styles.notifInfo}>
                                        {senderProfiles[notif.fromId]?.avatarUrl ? (
                                            <Image source={{ uri: senderProfiles[notif.fromId].avatarUrl }} style={[styles.avatar, { borderRadius: 20 }]} />
                                        ) : (
                                            <View style={[styles.avatar, { backgroundColor: senderProfiles[notif.fromId]?.avatarColor || '#007AFF' }]}>
                                                <ThemedText style={styles.avatarText}>{notif.fromName.charAt(0)}</ThemedText>
                                            </View>
                                        )}
                                        <View style={styles.textContainer}>
                                            <ThemedText style={styles.notifText}>
                                                <ThemedText style={styles.bold}>{notif.fromName}</ThemedText> invited you to join <ThemedText style={styles.bold}>{notif.groupName}</ThemedText>
                                            </ThemedText>
                                            <ThemedText style={styles.username}>@{notif.fromId}</ThemedText>
                                        </View>
                                    </View>
                                    <View style={styles.actionRow}>
                                        <TouchableOpacity
                                            style={[styles.button, styles.acceptButton, isProcessingInvite === notif.id && { opacity: 0.7 }]}
                                            onPress={() => handleInvite(notif, 'ACCEPTED')}
                                            disabled={isProcessingInvite === notif.id}
                                        >
                                            {isProcessingInvite === notif.id ? (
                                                <ActivityIndicator color="#FFF" size="small" />
                                            ) : (
                                                <ThemedText style={styles.acceptButtonText}>Accept</ThemedText>
                                            )}
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[styles.button, styles.rejectButton, { backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }, isProcessingInvite === notif.id && { opacity: 0.7 }]}
                                            onPress={() => handleInvite(notif, 'REJECTED')}
                                            disabled={isProcessingInvite === notif.id}
                                        >
                                            <ThemedText style={[styles.rejectButtonText, { color: isDark ? '#fff' : '#000' }]}>Decline</ThemedText>
                                        </TouchableOpacity>
                                    </View>
                                </>
                            ) : (
                                <>
                                    <View style={styles.notifInfo}>
                                        {senderProfiles[notif.fromId]?.avatarUrl ? (
                                            <Image source={{ uri: senderProfiles[notif.fromId].avatarUrl }} style={[styles.avatar, { borderRadius: 20 }]} />
                                        ) : (
                                            <View style={[styles.avatar, { backgroundColor: notif.type === 'EXPENSE_DISPUTED' ? '#FF3B30' : '#34C759' }]}>
                                                <IconSymbol
                                                    name={notif.type === 'EXPENSE_DISPUTED' ? 'exclamationmark.bubble.fill' : 'dollarsign.circle.fill'}
                                                    size={24} color="#FFF"
                                                />
                                            </View>
                                        )}
                                        <View style={styles.textContainer}>
                                            <ThemedText style={styles.notifText}>
                                                {notif.type === 'EXPENSE_ADDED' && <><ThemedText style={styles.bold}>{notif.fromName}</ThemedText> added an expense: <ThemedText style={styles.bold}>{notif.subject}</ThemedText></>}
                                                {notif.type === 'EXPENSE_UPDATED' && <><ThemedText style={styles.bold}>{notif.fromName}</ThemedText> updated expense: <ThemedText style={styles.bold}>{notif.subject}</ThemedText></>}
                                                {notif.type === 'EXPENSE_DISPUTED' && <><ThemedText style={styles.bold}>{notif.fromName}</ThemedText> disputed: <ThemedText style={styles.bold}>{notif.subject}</ThemedText></>}
                                                {notif.type === 'EXPENSE_SETTLED' && <><ThemedText style={styles.bold}>{notif.fromName}</ThemedText> marked as paid: <ThemedText style={styles.bold}>{notif.subject}</ThemedText></>}
                                            </ThemedText>
                                            <ThemedText style={styles.amountText}>₹{notif.amount}</ThemedText>
                                            {notif.disputeMessage && <ThemedText style={styles.disputeText}>"{notif.disputeMessage}"</ThemedText>}
                                            <ThemedText style={styles.username}>In {notif.groupName}</ThemedText>
                                        </View>
                                    </View>
                                    <View style={styles.actionRow}>
                                        {(notif.type === 'EXPENSE_ADDED' || notif.type === 'EXPENSE_UPDATED') && (
                                            <>
                                                <TouchableOpacity
                                                    style={[styles.button, styles.acceptButton, { backgroundColor: '#007AFF' }, (isSettling === notif.id || isSendingDispute) && { opacity: 0.7 }]}
                                                    onPress={() => handlePayNow(notif)}
                                                    disabled={isSettling === notif.id || isSendingDispute}
                                                >
                                                    {isSettling === notif.id ? (
                                                        <ActivityIndicator color="#FFF" size="small" />
                                                    ) : (
                                                        <ThemedText style={styles.acceptButtonText}>Pay Now</ThemedText>
                                                    )}
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.button, styles.rejectButton, { backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }, (isSettling === notif.id || isSendingDispute) && { opacity: 0.7 }]}
                                                    onPress={() => { setActiveNotif(notif); setIsDisputeVisible(true); }}
                                                    disabled={isSettling === notif.id || isSendingDispute}
                                                >
                                                    <ThemedText style={[styles.rejectButtonText, { color: isDark ? '#fff' : '#000' }]}>Dispute</ThemedText>
                                                </TouchableOpacity>
                                            </>
                                        )}
                                        {notif.type === 'EXPENSE_SETTLED' && (
                                            <TouchableOpacity
                                                style={[styles.button, styles.acceptButton, { backgroundColor: '#FF9500' }, isConfirming === notif.id && { opacity: 0.7 }]}
                                                onPress={() => handleConfirmReceipt(notif)}
                                                disabled={isConfirming === notif.id}
                                            >
                                                {isConfirming === notif.id ? (
                                                    <ActivityIndicator color="#FFF" size="small" />
                                                ) : (
                                                    <ThemedText style={styles.acceptButtonText}>Confirm Receipt</ThemedText>
                                                )}
                                            </TouchableOpacity>
                                        )}
                                        {notif.type === 'EXPENSE_DISPUTED' && (
                                            <TouchableOpacity
                                                style={[styles.button, styles.acceptButton, { backgroundColor: '#FF3B30' }, isReviewing === notif.id && { opacity: 0.7 }]}
                                                onPress={() => handleReviewDispute(notif)}
                                                disabled={isReviewing === notif.id}
                                            >
                                                {isReviewing === notif.id ? (
                                                    <ActivityIndicator color="#FFF" size="small" />
                                                ) : (
                                                    <ThemedText style={styles.acceptButtonText}>Review Change</ThemedText>
                                                )}
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </>
                            )}
                        </View>
                    ))
                )}
            </ScrollView>

            <Modal visible={isDisputeVisible} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={[styles.disputeSheet, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                        <ThemedText style={styles.disputeTitle}>Suggest a Change</ThemedText>
                        <TextInput
                            style={[styles.disputeInput, { color: isDark ? '#FFF' : '#000', borderColor: isDark ? '#333' : '#EEE' }]}
                            placeholder="Why do you want to change this? (e.g. wrong amount, split error)"
                            placeholderTextColor="#888"
                            multiline
                            value={disputeMsg}
                            onChangeText={setDisputeMsg}
                        />
                        <View style={styles.modalActions}>
                            <TouchableOpacity style={styles.modalBtn} onPress={() => setIsDisputeVisible(false)} disabled={isSendingDispute}>
                                <ThemedText style={styles.cancelText}>Cancel</ThemedText>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.modalBtn, styles.submitBtn, isSendingDispute && { opacity: 0.7 }]} onPress={handleDispute} disabled={isSendingDispute}>
                                {isSendingDispute ? (
                                    <ActivityIndicator color="#FFF" size="small" />
                                ) : (
                                    <ThemedText style={styles.submitText}>Send Dispute</ThemedText>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        paddingVertical: 24,
        paddingHorizontal: 20,
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 24,
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.1,
                shadowRadius: 12,
            },
            android: {
                elevation: 4,
            }
        }),
        zIndex: 10,
        marginBottom: 20,
    },
    title: { fontSize: 34, fontWeight: '900' },
    scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
    notifCard: {
        padding: 16,
        borderRadius: 24,
        marginBottom: 12,
        ...Platform.select({
            ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10 },
            android: { elevation: 2 }
        })
    },
    notifInfo: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
    avatar: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    avatarText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
    textContainer: { flex: 1 },
    notifText: { fontSize: 13, lineHeight: 18 },
    bold: { fontWeight: '700' },
    username: { fontSize: 11, opacity: 0.4, fontWeight: '600', marginTop: 2 },
    amountText: { fontSize: 18, fontWeight: '800', color: '#4CD964', marginVertical: 2 },
    actionRow: { flexDirection: 'row', gap: 10 },
    button: { flex: 1, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    acceptButton: { backgroundColor: '#007AFF' },
    acceptButtonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
    rejectButton: {},
    rejectButtonText: { fontWeight: '700', fontSize: 14 },
    emptyState: { alignItems: 'center', marginTop: 100, paddingHorizontal: 40 },
    iconCircle: { width: 100, height: 100, borderRadius: 50, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
    emptyTitle: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
    emptySubtitle: { fontSize: 15, opacity: 0.5, textAlign: 'center', lineHeight: 22 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    disputeSheet: { padding: 25, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingBottom: 40 },
    disputeTitle: { fontSize: 20, fontWeight: '800', marginBottom: 15 },
    disputeInput: { borderWidth: 1.5, borderRadius: 16, padding: 15, height: 120, textAlignVertical: 'top', marginBottom: 20 },
    modalActions: { flexDirection: 'row', gap: 15 },
    modalBtn: { flex: 1, height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
    submitBtn: { backgroundColor: '#FF3B30' },
    submitText: { color: '#FFF', fontWeight: '700' },
    cancelText: { fontWeight: '700', opacity: 0.5 },
    disputeText: { fontSize: 13, color: '#FF3B30', fontStyle: 'italic', marginTop: 4 },
});
