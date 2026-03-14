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
import * as Linking from 'expo-linking';
import { UserSchema } from '@/services/schema';
import { authService } from '@/services/authService';
import { notificationService, Notification } from '@/services/notificationService';
import { groupService } from '@/services/groupService';
import { expenseService } from '@/services/expenseService';
import { useAuth } from '@/context/AuthContext';

export default function NotificationsScreen() {
    // Fix #7: Use the shared AuthContext instead of a separate getUser() call.
    // This avoids the "Please sign in" flash because the context already resolved on app start.
    const { user: currentUser, isLoading: isAuthLoading } = useAuth();

    const [notifications, setNotifications] = useState<Notification[]>([]);
    // Show loading only while auth is resolving OR while we're fetching notifications for the 1st time
    const [isLoadingNotifs, setIsLoadingNotifs] = useState(false);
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

    // Combined loading: auth still resolving OR fetching first batch of notifications
    const isLoading = isAuthLoading || isLoadingNotifs;

    useEffect(() => {
        if (!currentUser) return;

        setIsLoadingNotifs(true);
        const unsubscribe = notificationService.subscribeToNotifications(currentUser.id, (fetched) => {
            setNotifications(fetched);
            setIsLoadingNotifs(false);

            // Fetch sender profiles not yet in cache
            const senderIds = [...new Set(fetched.map(n => n.fromId))];
            const toFetch = senderIds.filter(id => !senderProfiles[id]);
            if (toFetch.length > 0) {
                Promise.all(toFetch.map(id => import('@/services/authService').then(m => m.authService.login(id)).catch(() => null)))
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
                await groupService.joinGroup(notif.groupId!, currentUser.id, currentUser.name);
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
            const payee = payeeResults.find((u: UserSchema) => u.id === notif.fromId);
            const upiId = payee?.upiId;

            if (!upiId) {
                Alert.alert('UPI ID Missing', `${notif.fromName} hasn't added their UPI ID yet. You can still mark as paid after paying manually.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Mark Paid', onPress: () => settlePayment(notif) }
                ]);
                return;
            }

            // Open UPI — skip canOpenURL because Android 11+ always returns false
            // for upi:// even if UPI apps are installed (package visibility restriction).
            // Instead just try to open and catch if no app is available.
            const url = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(notif.fromName)}&am=${notif.amount}&cu=INR&tn=${encodeURIComponent(notif.subject || 'Split Bill')}`;
            try {
                await Linking.openURL(url);
                // Give the user time to complete payment in the UPI app
                setTimeout(() => {
                    Alert.alert('Payment Done?', 'If you completed the payment in the UPI app, mark it as paid now.', [
                        { text: 'Not Yet', style: 'cancel' },
                        { text: 'Yes, Mark Paid', onPress: () => settlePayment(notif) }
                    ]);
                }, 1500);
            } catch (_upiErr) {
                // No UPI app installed or scheme not supported on this device
                Alert.alert(
                    'No UPI App Found',
                    "We couldn't open a UPI app on this device. Please pay manually using GPay / PhonePe / Paytm and then mark it as paid.",
                    [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Mark Paid Manually', onPress: () => settlePayment(notif) }
                    ]
                );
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
                                notif.groupId!,
                                notif.groupName!,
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
                    notifications.map((notif) => {
                        // Per-type accent color & labels
                        const typeConfig = (
                            {
                                GROUP_INVITE: { accent: '#007AFF', label: 'GROUP INVITE', icon: 'person.badge.plus.fill' as const, iconColor: '#007AFF' },
                                EXPENSE_ADDED: { accent: '#FF9500', label: 'NEW BILL', icon: 'creditcard.fill' as const, iconColor: '#FF9500' },
                                EXPENSE_UPDATED: { accent: '#5856D6', label: 'BILL UPDATED', icon: 'pencil.circle.fill' as const, iconColor: '#5856D6' },
                                EXPENSE_DISPUTED: { accent: '#FF3B30', label: 'DISPUTED', icon: 'exclamationmark.bubble.fill' as const, iconColor: '#FF3B30' },
                                EXPENSE_SETTLED: { accent: '#34C759', label: 'PAID — CONFIRM', icon: 'checkmark.seal.fill' as const, iconColor: '#34C759' },
                                SYSTEM_BROADCAST: { accent: '#8E8E93', label: 'SYSTEM', icon: 'bell.fill' as const, iconColor: '#8E8E93' },
                            } as Record<string, { accent: string; label: string; icon: any; iconColor: string }>
                        )[notif.type] ?? { accent: '#8E8E93', label: notif.type, icon: 'bell.fill' as const, iconColor: '#8E8E93' };

                        const senderProfile = senderProfiles[notif.fromId];

                        return (
                            <View
                                key={notif.id}
                                style={[
                                    styles.notifCard,
                                    { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF', borderLeftColor: typeConfig.accent }
                                ]}
                            >
                                {/* ── TYPE BADGE ── */}
                                <View style={[styles.typeBadge, { backgroundColor: typeConfig.accent + '18' }]}>
                                    <IconSymbol name={typeConfig.icon} size={11} color={typeConfig.accent} />
                                    <ThemedText style={[styles.typeBadgeText, { color: typeConfig.accent }]}>
                                        {typeConfig.label}
                                    </ThemedText>
                                </View>

                                {/* ── WHO ── */}
                                <View style={styles.actorRow}>
                                    {senderProfile?.avatarUrl ? (
                                        <Image source={{ uri: senderProfile.avatarUrl }} style={styles.avatar} />
                                    ) : (
                                        <View style={[styles.avatar, { backgroundColor: senderProfile?.avatarColor || typeConfig.accent }]}>
                                            <ThemedText style={styles.avatarText}>{notif.fromName.charAt(0).toUpperCase()}</ThemedText>
                                        </View>
                                    )}
                                    <View style={{ flex: 1, marginLeft: 10 }}>
                                        <ThemedText style={[styles.actorName, { color: isDark ? '#FFF' : '#000' }]}>
                                            {notif.fromName}
                                        </ThemedText>
                                        <ThemedText style={styles.actorId}>@{notif.fromId}</ThemedText>
                                    </View>
                                </View>

                                {/* ── WHAT / AMOUNT (expense types only, not SYSTEM_BROADCAST or GROUP_INVITE) ── */}
                                {notif.type !== 'GROUP_INVITE' && notif.type !== 'SYSTEM_BROADCAST' && (
                                    <View style={[styles.expenseBox, { backgroundColor: isDark ? '#2C2C2E' : '#F8F9FA' }]}>
                                        <View style={{ flex: 1 }}>
                                            <ThemedText style={styles.expenseLabel}>FOR</ThemedText>
                                            <ThemedText style={[styles.expenseSubject, { color: isDark ? '#FFF' : '#000' }]} numberOfLines={2}>
                                                {notif.subject || '—'}
                                            </ThemedText>
                                            <View style={styles.groupRow}>
                                                <IconSymbol name="person.3.fill" size={11} color={isDark ? '#888' : '#AAA'} />
                                                <ThemedText style={styles.groupName}>{notif.groupName}</ThemedText>
                                            </View>
                                        </View>
                                        <View style={styles.amountCol}>
                                            <ThemedText style={styles.amountLabel}>AMOUNT</ThemedText>
                                            <ThemedText style={[styles.amountValue, { color: typeConfig.accent }]}>
                                                ₹{notif.amount}
                                            </ThemedText>
                                        </View>
                                    </View>
                                )}

                                {/* ── GROUP INVITE detail ── */}
                                {notif.type === 'GROUP_INVITE' && (
                                    <View style={[styles.inviteBox, { backgroundColor: isDark ? '#2C2C2E' : '#F8F9FA' }]}>
                                        <IconSymbol name="person.3.fill" size={16} color="#007AFF" />
                                        <View style={{ marginLeft: 10, flex: 1 }}>
                                            <ThemedText style={styles.expenseLabel}>INVITED YOU TO</ThemedText>
                                            <ThemedText style={[styles.expenseSubject, { color: isDark ? '#FFF' : '#000' }]}>
                                                {notif.groupName}
                                            </ThemedText>
                                        </View>
                                    </View>
                                )}

                                {/* ── SYSTEM BROADCAST message box ── */}
                                {notif.type === 'SYSTEM_BROADCAST' && notif.disputeMessage && (
                                    <View style={[styles.broadcastBox, { backgroundColor: isDark ? '#2C2C2E' : '#F0F6FF', borderColor: '#007AFF30' }]}>
                                        <IconSymbol name="megaphone.fill" size={13} color="#007AFF" />
                                        <ThemedText style={styles.broadcastText}>{notif.disputeMessage}</ThemedText>
                                    </View>
                                )}

                                {/* ── DISPUTE MESSAGE (only for non-broadcast types) ── */}
                                {notif.type !== 'SYSTEM_BROADCAST' && notif.disputeMessage && (
                                    <View style={[styles.disputeBox, { borderColor: '#FF3B3040', backgroundColor: '#FF3B3010' }]}>
                                        <IconSymbol name="quote.bubble.fill" size={13} color="#FF3B30" />
                                        <ThemedText style={styles.disputeReason}>"{notif.disputeMessage}"</ThemedText>
                                    </View>
                                )}

                                {/* ── ACTION BUTTONS ── */}
                                <View style={styles.actionRow}>
                                    {notif.type === 'GROUP_INVITE' && (
                                        <>
                                            <TouchableOpacity
                                                style={[styles.btn, { backgroundColor: '#007AFF' }, isProcessingInvite === notif.id && { opacity: 0.7 }]}
                                                onPress={() => handleInvite(notif, 'ACCEPTED')}
                                                disabled={isProcessingInvite === notif.id}
                                            >
                                                {isProcessingInvite === notif.id
                                                    ? <ActivityIndicator color="#FFF" size="small" />
                                                    : <ThemedText style={styles.btnText}>✓ Accept</ThemedText>
                                                }
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[styles.btn, { backgroundColor: isDark ? '#3A3A3C' : '#F2F2F7' }, isProcessingInvite === notif.id && { opacity: 0.7 }]}
                                                onPress={() => handleInvite(notif, 'REJECTED')}
                                                disabled={isProcessingInvite === notif.id}
                                            >
                                                <ThemedText style={[styles.btnText, { color: isDark ? '#FFF' : '#000' }]}>✕ Decline</ThemedText>
                                            </TouchableOpacity>
                                        </>
                                    )}

                                    {(notif.type === 'EXPENSE_ADDED' || notif.type === 'EXPENSE_UPDATED') && (
                                        <>
                                            <TouchableOpacity
                                                style={[styles.btn, { backgroundColor: '#007AFF' }, (isSettling === notif.id) && { opacity: 0.7 }]}
                                                onPress={() => handlePayNow(notif)}
                                                disabled={isSettling === notif.id || isSendingDispute}
                                            >
                                                {isSettling === notif.id
                                                    ? <ActivityIndicator color="#FFF" size="small" />
                                                    : <ThemedText style={styles.btnText}>💸 Pay Now</ThemedText>
                                                }
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[styles.btn, { backgroundColor: isDark ? '#3A3A3C' : '#F2F2F7' }, (isSendingDispute) && { opacity: 0.7 }]}
                                                onPress={() => { setActiveNotif(notif); setIsDisputeVisible(true); }}
                                                disabled={isSettling === notif.id || isSendingDispute}
                                            >
                                                <ThemedText style={[styles.btnText, { color: isDark ? '#FF6B6B' : '#FF3B30' }]}>✎ Dispute</ThemedText>
                                            </TouchableOpacity>
                                        </>
                                    )}

                                    {notif.type === 'EXPENSE_SETTLED' && (
                                        <TouchableOpacity
                                            style={[styles.btn, { backgroundColor: '#34C759', flex: 1 }, isConfirming === notif.id && { opacity: 0.7 }]}
                                            onPress={() => handleConfirmReceipt(notif)}
                                            disabled={isConfirming === notif.id}
                                        >
                                            {isConfirming === notif.id
                                                ? <ActivityIndicator color="#FFF" size="small" />
                                                : <ThemedText style={styles.btnText}>✓ Confirm Receipt</ThemedText>
                                            }
                                        </TouchableOpacity>
                                    )}

                                    {notif.type === 'EXPENSE_DISPUTED' && (
                                        <TouchableOpacity
                                            style={[styles.btn, { backgroundColor: '#FF3B30', flex: 1 }, isReviewing === notif.id && { opacity: 0.7 }]}
                                            onPress={() => handleReviewDispute(notif)}
                                            disabled={isReviewing === notif.id}
                                        >
                                            {isReviewing === notif.id
                                                ? <ActivityIndicator color="#FFF" size="small" />
                                                : <ThemedText style={styles.btnText}>⚠ Review & Resend</ThemedText>
                                            }
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>
                        );
                    })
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
            ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 12 },
            android: { elevation: 4 }
        }),
        zIndex: 10,
        marginBottom: 20,
    },
    title: { fontSize: 34, fontWeight: '900' },
    scrollContent: { paddingHorizontal: 16, paddingBottom: 40 },

    // ── Card ──
    notifCard: {
        borderRadius: 20,
        marginBottom: 14,
        padding: 16,
        borderLeftWidth: 4,
        ...Platform.select({
            ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.07, shadowRadius: 12 },
            android: { elevation: 3 }
        })
    },

    // ── Type badge ──
    typeBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 8,
        marginBottom: 12,
        gap: 5,
    },
    typeBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },

    // ── Actor row ──
    actorRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    avatar: { width: 42, height: 42, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
    avatarText: { color: '#FFF', fontSize: 17, fontWeight: '800' },
    actorName: { fontSize: 15, fontWeight: '700' },
    actorId: { fontSize: 11, opacity: 0.4, fontWeight: '600', marginTop: 1 },

    // ── Expense detail box ──
    expenseBox: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        padding: 13,
        marginBottom: 12,
        gap: 12,
    },
    expenseLabel: { fontSize: 9, fontWeight: '800', opacity: 0.4, letterSpacing: 0.8, marginBottom: 3 },
    expenseSubject: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
    groupRow: { flexDirection: 'row', alignItems: 'center', marginTop: 5, gap: 4 },
    groupName: { fontSize: 11, opacity: 0.45, fontWeight: '600' },

    // ── Amount col (inside expense box) ──
    amountCol: { alignItems: 'flex-end', minWidth: 70 },
    amountLabel: { fontSize: 9, fontWeight: '800', opacity: 0.4, letterSpacing: 0.8, marginBottom: 3 },
    amountValue: { fontSize: 22, fontWeight: '900' },

    // ── Invite box ──
    inviteBox: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        padding: 13,
        marginBottom: 12,
    },

    // ── Dispute reason ──
    disputeBox: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        borderWidth: 1,
        borderRadius: 12,
        padding: 11,
        marginBottom: 12,
    },
    disputeReason: { flex: 1, fontSize: 13, color: '#FF3B30', fontStyle: 'italic', lineHeight: 18 },

    // ── Broadcast message box ──
    broadcastBox: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        borderWidth: 1,
        borderRadius: 12,
        padding: 11,
        marginBottom: 12,
    },
    broadcastText: { flex: 1, fontSize: 13, color: '#007AFF', lineHeight: 18, fontWeight: '600' },

    // ── Action buttons ──
    actionRow: { flexDirection: 'row', gap: 10 },
    btn: { flex: 1, height: 42, borderRadius: 13, justifyContent: 'center', alignItems: 'center' },
    btnText: { color: '#FFF', fontWeight: '700', fontSize: 13 },

    // ── Empty state ──
    emptyState: { alignItems: 'center', marginTop: 100, paddingHorizontal: 40 },
    iconCircle: { width: 100, height: 100, borderRadius: 50, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
    emptyTitle: { fontSize: 22, fontWeight: '800', marginBottom: 8 },
    emptySubtitle: { fontSize: 15, opacity: 0.5, textAlign: 'center', lineHeight: 22 },

    // ── Dispute modal ──
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    disputeSheet: { padding: 25, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingBottom: 40 },
    disputeTitle: { fontSize: 20, fontWeight: '800', marginBottom: 15 },
    disputeInput: { borderWidth: 1.5, borderRadius: 16, padding: 15, height: 120, textAlignVertical: 'top', marginBottom: 20 },
    modalActions: { flexDirection: 'row', gap: 15 },
    modalBtn: { flex: 1, height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
    submitBtn: { backgroundColor: '#FF3B30' },
    submitText: { color: '#FFF', fontWeight: '700' },
    cancelText: { fontWeight: '700', opacity: 0.5 },
});
