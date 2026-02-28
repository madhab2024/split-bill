import React, { useEffect, useState } from 'react';
import {
    StyleSheet,
    TouchableOpacity,
    View,
    Alert,
    ScrollView,
    Dimensions,
    Platform,
    Image,
    Modal,
    TextInput,
    ActivityIndicator,
    KeyboardAvoidingView
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useAuth } from '@/context/AuthContext';
import { UserSchema } from '@/services/schema';
import { Colors, Fonts, DEFAULT_AVATARS } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useToast } from '@/components/ui/toast';
import { groupService, Group } from '@/services/groupService';
import { expenseService } from '@/services/expenseService';
import { notificationService, Notification } from '@/services/notificationService';
import { helpService } from '@/services/helpService';
import { ExpenseSchema } from '@/services/schema';
import * as ImagePicker from 'expo-image-picker';
import { cloudinaryService } from '@/services/cloudinaryService';

const { width } = Dimensions.get('window');

export default function ProfileScreen() {
    const { user, logout, updateUser } = useAuth();
    const router = useRouter();
    const colorScheme = useColorScheme();
    const insets = useSafeAreaInsets();
    const isDark = colorScheme === 'dark';
    const { showToast } = useToast();

    // Modal Visibility States
    const [isAccountModalVisible, setIsAccountModalVisible] = useState(false);
    const [isNotificationModalVisible, setIsNotificationModalVisible] = useState(false);
    const [isDisplayModalVisible, setIsDisplayModalVisible] = useState(false);
    const [isSupportModalVisible, setIsSupportModalVisible] = useState(false);
    const [isPrivacyModalVisible, setIsPrivacyModalVisible] = useState(false);
    const [isBroadcastModalVisible, setIsBroadcastModalVisible] = useState(false);
    const [isAvatarModalVisible, setIsAvatarModalVisible] = useState(false);

    // Feature States
    const [isEditingName, setIsEditingName] = useState(false);
    const [newName, setNewName] = useState(user?.name || '');
    const [isSilentMode, setIsSilentMode] = useState(false);
    const [supportMsg, setSupportMsg] = useState('');
    const [newUpiId, setNewUpiId] = useState(user?.upiId || '');
    const [isSendingSupport, setIsSendingSupport] = useState(false);
    const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [broadcastTitle, setBroadcastTitle] = useState('');
    const [broadcastMsg, setBroadcastMsg] = useState('');
    const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
    const [newPhoneNumber, setNewPhoneNumber] = useState(user?.phoneNumber || '');

    const handleLogout = () => {
        console.log("👋 [Profile] Logout requested.");
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

        const onConfirmLogout = async () => {
            console.log("👋 [Profile] User confirmed logout.");
            setIsLoggingOut(true);
            try {
                await logout();
                console.log("👋 [Profile] Context logout complete.");
                showToast('Logged out successfully', 'info');
                router.replace('/');
            } catch (e) {
                console.error('👋 [Profile] Logout failed:', e);
                showToast('Logout failed', 'error');
            } finally {
                setIsLoggingOut(false);
            }
        };

        if (Platform.OS === 'web') {
            if (window.confirm('Are you sure you want to sign out? Your data is synced to the cloud.')) {
                onConfirmLogout();
            }
        } else {
            Alert.alert(
                'Sign Out',
                'Are you sure you want to exit? Your data is synced to the cloud.',
                [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Sign Out', style: 'destructive', onPress: onConfirmLogout },
                ]
            );
        }
    };

    const [groups, setGroups] = useState<Group[]>([]);
    const [expenses, setExpenses] = useState<ExpenseSchema[]>([]);

    useEffect(() => {
        if (!user) return;
        const unsubGroups = groupService.subscribeToUserGroups(user.id, setGroups);
        const unsubExpenses = expenseService.subscribeToUserExpenses(user.id, setExpenses);
        return () => {
            unsubGroups();
            unsubExpenses();
        };
    }, [user]);

    const { toReceive, toPay } = user ? expenseService.getSummaryForUser(expenses, user.id) : { toReceive: 0, toPay: 0 };

    const formatCurrency = (amount: number) => {
        if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`;
        return `₹${amount.toFixed(0)}`;
    };

    const handleSendBroadcast = async () => {
        if (!broadcastTitle.trim() || !broadcastMsg.trim() || !user) return;
        setIsSendingBroadcast(true);
        try {
            await notificationService.sendBroadcastNotification(user.id, user.name, broadcastTitle.trim(), broadcastMsg.trim());
            setBroadcastTitle('');
            setBroadcastMsg('');
            setIsBroadcastModalVisible(false);
            showToast('Announcement broadcasted to all users!', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to send broadcast', 'error');
        } finally {
            setIsSendingBroadcast(false);
        }
    };

    const onPressItem = (label: string) => {
        Haptics.selectionAsync();
        if (label === 'Account') {
            setNewName(user?.name || '');
            setNewUpiId(user?.upiId || '');
            setNewPhoneNumber(user?.phoneNumber || '');
            setIsEditingName(false);
            setIsAccountModalVisible(true);
        }
        else if (label === 'Appearance') setIsDisplayModalVisible(true);
        else if (label === 'Support') setIsSupportModalVisible(true);
        else if (label === 'Privacy') setIsPrivacyModalVisible(true);
        else if (label === 'Notifications') {
            if (user) {
                notificationService.getNotifications(user.id).then(setNotifications);
                setIsNotificationModalVisible(true);
            }
        }
    };

    const [isUpdatingAccount, setIsUpdatingAccount] = useState(false);
    const handleUpdateAccount = async () => {
        if (!newName.trim() || !user) return;
        try {
            setIsUpdatingAccount(true);
            // Basic normalization for phone number (keep last 10 digits as per contactService)
            let normalizedPhone = newPhoneNumber.replace(/[^\d]/g, '');
            if (normalizedPhone.length >= 10) {
                normalizedPhone = normalizedPhone.slice(-10);
            }

            await updateUser({
                name: newName.trim(),
                upiId: newUpiId.trim(),
                phoneNumber: normalizedPhone || undefined
            });
            setIsEditingName(false);
            setIsAccountModalVisible(false);
            showToast('Profile updated!', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Update failed', 'error');
        } finally {
            setIsUpdatingAccount(false);
        }
    };

    const handleSendSupport = async () => {
        if (!supportMsg.trim() || !user) return;
        setIsSendingSupport(true);
        try {
            await helpService.sendHelpRequest(user.id, user.name, supportMsg);
            setSupportMsg('');
            setIsSupportModalVisible(false);
            showToast('Request sent! We will contact you.', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to send request', 'error');
        } finally {
            setIsSendingSupport(false);
        }
    };

    const handlePickAvatar = async () => {
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.7,
        });

        if (!result.canceled && result.assets[0].uri) {
            setIsUploadingAvatar(true);
            try {
                const imageUrl = await cloudinaryService.uploadImage(result.assets[0].uri, 'avatars');
                await updateUser({ avatarUrl: imageUrl });
                showToast('Profile picture updated!', 'success');
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            } catch (error: any) {
                showToast(error.message || 'Failed to upload photo', 'error');
            } finally {
                setIsUploadingAvatar(false);
            }
        }
    };

    const handleSelectDefaultAvatar = async (url: string) => {
        setIsUploadingAvatar(true);
        try {
            await updateUser({ avatarUrl: url });
            setIsAvatarModalVisible(false);
            showToast('Avatar updated!', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to update avatar', 'error');
        } finally {
            setIsUploadingAvatar(false);
        }
    };

    if (!user) return null;

    const colors = Colors[isDark ? 'dark' : 'light'];
    const surfaceColor = colors.surface;
    const secondaryBg = colors.background;

    return (
        <ThemedView style={[styles.container, { backgroundColor: secondaryBg }]}>
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
            >
                {/* Dynamic Header Section */}
                <View style={[styles.headerGradient, { backgroundColor: user.avatarColor, height: 260 + insets.top }]}>
                    <View style={[styles.headerContent, { paddingTop: insets.top + 20 }]}>
                        <View style={styles.headerTopButtons}>
                            <TouchableOpacity style={styles.blurButton} onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}>
                                <IconSymbol name="link" size={20} color="#FFF" />
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>

                {/* Profile Card Overlay */}
                <View style={styles.mainContent}>
                    <View style={[styles.profileInfoCard, { backgroundColor: surfaceColor }]}>
                        <TouchableOpacity
                            style={[styles.avatarWrapper, { borderColor: surfaceColor }]}
                            onPress={() => setIsAvatarModalVisible(true)}
                            disabled={isUploadingAvatar}
                        >
                            <View style={[styles.avatarMain, { backgroundColor: '#FFFFFF', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8 }]}>
                                {isUploadingAvatar ? (
                                    <ActivityIndicator color={user.avatarColor} />
                                ) : user.avatarUrl ? (
                                    <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} />
                                ) : (
                                    <ThemedText style={[styles.avatarLetter, { color: user.avatarColor }]}>
                                        {user.name.charAt(0).toUpperCase()}
                                    </ThemedText>
                                )}
                            </View>
                            <View style={[styles.editBadge, { borderColor: surfaceColor }]}>
                                <IconSymbol name="plus" size={14} color="#FFF" />
                            </View>
                        </TouchableOpacity>

                        <View style={styles.nameSection}>
                            <ThemedText style={styles.displayName}>{user.name}</ThemedText>
                            <View style={[styles.userIdBadge, { backgroundColor: user.avatarColor + '20', alignSelf: 'center', marginTop: 8 }]}>
                                <ThemedText style={[styles.userIdText, { color: user.avatarColor }]}>@{user.id}</ThemedText>
                            </View>

                            {user.upiId && (
                                <View style={[styles.upiBadgeCompact, { backgroundColor: '#4CD96415', marginTop: 8 }]}>
                                    <IconSymbol name="creditcard.fill" size={12} color="#4CD964" />
                                    <ThemedText style={styles.upiTextCompact} numberOfLines={1}>{user.upiId}</ThemedText>
                                </View>
                            )}
                        </View>

                        <View style={[styles.statsGrid, { borderTopColor: colors.border }]}>
                            <StatBox label="GROUPS" value={groups.length.toString().padStart(2, '0')} isDark={isDark} />
                            <StatBox label="OWED" value={formatCurrency(toReceive)} color={colors.success} isDark={isDark} />
                            <StatBox label="OWE" value={formatCurrency(toPay)} color={colors.error} isDark={isDark} />
                        </View>
                    </View>

                    {/* Settings Section */}
                    <SectionTitle title="Personal Preferences" />
                    <View style={[styles.menuBlock, { backgroundColor: surfaceColor }]}>
                        <SettingsItem
                            icon="person.fill"
                            label="Account Details"
                            color="#007AFF"
                            isDark={isDark}
                            onPress={() => onPressItem('Account')}
                        />
                        <SettingsItem
                            icon="bell.fill"
                            label="Notification Settings"
                            color="#FF9500"
                            isDark={isDark}
                            onPress={() => onPressItem('Notifications')}
                        />
                        <SettingsItem
                            icon="moon.fill"
                            label="Display & Appearance"
                            color="#5856D6"
                            isDark={isDark}
                            onPress={() => onPressItem('Appearance')}
                        />
                    </View>

                    <SectionTitle title="More" />
                    <View style={[styles.menuBlock, { backgroundColor: surfaceColor }]}>
                        <SettingsItem
                            icon="paperplane.fill"
                            label="Customer Support"
                            color="#34C759"
                            isDark={isDark}
                            onPress={() => onPressItem('Support')}
                        />
                        <SettingsItem
                            icon="link"
                            label="Privacy & Security"
                            color="#AF52DE"
                            isDark={isDark}
                            onPress={() => onPressItem('Privacy')}
                        />
                    </View>

                    {user.id === 'admin_21' && (
                        <>
                            <SectionTitle title="System Admin" />
                            <View style={[styles.menuBlock, { backgroundColor: surfaceColor }]}>
                                <SettingsItem
                                    icon="command"
                                    label="Admin Control Panel"
                                    color="#FF3B30"
                                    isDark={isDark}
                                    onPress={() => router.push('/admin')}
                                />
                                <SettingsItem
                                    icon="megaphone.fill"
                                    label="Broadcast Announcement"
                                    color="#FF3B30"
                                    isDark={isDark}
                                    onPress={() => setIsBroadcastModalVisible(true)}
                                />
                            </View>
                        </>
                    )}

                    <TouchableOpacity
                        style={[styles.logoutRow, { backgroundColor: surfaceColor }]}
                        onPress={handleLogout}
                    >
                        <View style={[styles.iconSquare, { backgroundColor: '#FF3B3015' }]}>
                            <IconSymbol name="arrow.left.square.fill" size={20} color="#FF3B30" />
                        </View>
                        <ThemedText style={styles.logoutLabel}>Log Out of Account</ThemedText>
                        <IconSymbol name="chevron.right" size={14} color="#FF3B3040" />
                    </TouchableOpacity>

                    <View style={styles.appFooter}>
                        <Image
                            source={require('@/assets/images/logo.png')}
                            style={{ width: 40, height: 40, opacity: 0.2, marginBottom: 10, borderRadius: 20 }}
                            resizeMode="cover"
                        />
                        <ThemedText style={styles.footerBrand}>SPLITBILL</ThemedText>
                        <ThemedText style={styles.footerVersion}>Version 2.4.0 (Build 1205)</ThemedText>
                    </View>
                </View>
            </ScrollView>

            {/* ACCOUNT MODAL */}
            <SettingsModal
                visible={isAccountModalVisible}
                onClose={() => setIsAccountModalVisible(false)}
                title="Account Details"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <View style={styles.accountHeader}>
                        <TouchableOpacity onPress={handlePickAvatar} disabled={isUploadingAvatar}>
                            <View style={[styles.avatarMain, { backgroundColor: user.avatarUrl ? 'transparent' : user.avatarColor, width: 80, height: 80, borderRadius: 40 }]}>
                                {isUploadingAvatar ? (
                                    <ActivityIndicator color="#FFF" />
                                ) : user.avatarUrl ? (
                                    <Image source={{ uri: user.avatarUrl }} style={{ width: 80, height: 80, borderRadius: 40 }} />
                                ) : (
                                    <ThemedText style={[styles.avatarLetter, { fontSize: 32 }]}>{user.name.charAt(0)}</ThemedText>
                                )}
                            </View>
                            <View style={[styles.editBadgeSmall, { borderColor: surfaceColor }]}>
                                <IconSymbol name="pencil" size={12} color="#FFF" />
                            </View>
                        </TouchableOpacity>
                        <ThemedText style={styles.modalSubtitle}>Manage your Identity</ThemedText>
                    </View>

                    <View style={styles.inputGroup}>
                        <ThemedText style={styles.modalLabel}>DISPLAY NAME</ThemedText>
                        <TextInput
                            style={[styles.modalInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#EEE' }]}
                            value={newName}
                            onChangeText={setNewName}
                        />
                    </View>

                    <View style={styles.inputGroup}>
                        <ThemedText style={styles.modalLabel}>UNIQUE ID (Read-only)</ThemedText>
                        <ThemedText style={[styles.modalValue, { opacity: 0.5 }]}>@{user.id}</ThemedText>
                    </View>

                    <View style={styles.inputGroup}>
                        <ThemedText style={styles.modalLabel}>UPI ID (For Payments)</ThemedText>
                        <TextInput
                            style={[styles.modalInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#EEE' }]}
                            value={newUpiId}
                            onChangeText={setNewUpiId}
                            placeholder="e.g. username@bank"
                            placeholderTextColor="#888"
                            autoCapitalize="none"
                        />
                    </View>
                    <View style={styles.inputGroup}>
                        <ThemedText style={styles.modalLabel}>PHONE NUMBER (For Contacts Sync)</ThemedText>
                        <TextInput
                            style={[styles.modalInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#EEE' }]}
                            value={newPhoneNumber}
                            onChangeText={setNewPhoneNumber}
                            placeholder="e.g. 9876543210"
                            placeholderTextColor="#888"
                            keyboardType="phone-pad"
                        />
                    </View>

                    <TouchableOpacity
                        style={[styles.primarySaveBtn, { backgroundColor: '#007AFF' }, isUpdatingAccount && { opacity: 0.7 }]}
                        onPress={handleUpdateAccount}
                        disabled={isUpdatingAccount}
                    >
                        {isUpdatingAccount ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <ThemedText style={styles.saveBtnText}>Save Account Changes</ThemedText>
                        )}
                    </TouchableOpacity>
                </View>
            </SettingsModal>

            {/* NOTIFICATIONS MODAL */}
            <SettingsModal
                visible={isNotificationModalVisible}
                onClose={() => setIsNotificationModalVisible(false)}
                title="Notifications"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <View style={styles.toggleRow}>
                        <View>
                            <ThemedText style={styles.settingMain}>Silent Mode</ThemedText>
                            <ThemedText style={styles.settingSub}>Disable all sound alerts</ThemedText>
                        </View>
                        <TouchableOpacity
                            onPress={() => setIsSilentMode(!isSilentMode)}
                            style={[styles.toggleBtn, { backgroundColor: isSilentMode ? '#4CD964' : '#8E8E93' }]}>
                            <View style={[styles.toggleKnob, { marginLeft: isSilentMode ? 20 : 2 }]} />
                        </TouchableOpacity>
                    </View>

                    <ThemedText style={styles.modalLabel}>RECENT LOGS</ThemedText>
                    <ScrollView style={{ maxHeight: 300 }}>
                        {notifications.length === 0 ? (
                            <ThemedText style={styles.emptyLog}>No notification history</ThemedText>
                        ) : (
                            notifications.slice(0, 10).map((n, i) => (
                                <View key={i} style={styles.logItem}>
                                    <View style={[styles.logDot, { backgroundColor: n.status === 'PENDING' || n.status === 'UNREAD' ? '#FF3B30' : '#AAA' }]} />
                                    <ThemedText style={styles.logText}>
                                        {n.type === 'SYSTEM_BROADCAST' ? `📢 ${n.subject}` :
                                            n.type === 'GROUP_INVITE' ? `${n.fromName} invited you` :
                                                `${n.fromName} added bill`}
                                    </ThemedText>
                                </View>
                            ))
                        )}
                    </ScrollView>
                </View>
            </SettingsModal>

            {/* DISPLAY MODAL */}
            <SettingsModal
                visible={isDisplayModalVisible}
                onClose={() => setIsDisplayModalVisible(false)}
                title="Display & Theme"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <View style={styles.themeOption}>
                        <IconSymbol name="sun.max.fill" size={24} color="#FF9500" />
                        <ThemedText style={styles.themeLabel}>Dynamic Theme</ThemedText>
                        <ThemedText style={styles.themeStatus}>Follows System</ThemedText>
                    </View>
                    <View style={styles.themeOption}>
                        <IconSymbol name="moon.fill" size={24} color="#5856D6" />
                        <ThemedText style={styles.themeLabel}>Current Mode</ThemedText>
                        <ThemedText style={styles.themeStatus}>{isDark ? 'Dark Mode' : 'Light Mode'}</ThemedText>
                    </View>
                    <ThemedText style={styles.infoNote}>App automatically adapts to your device settings for the best visual experience.</ThemedText>
                </View>
            </SettingsModal>

            {/* SUPPORT MODAL */}
            <SettingsModal
                visible={isSupportModalVisible}
                onClose={() => setIsSupportModalVisible(false)}
                title="Customer Support"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <ThemedText style={styles.modalLabel}>HOW CAN WE HELP?</ThemedText>
                    <TextInput
                        style={[styles.modalArea, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#EEE' }]}
                        placeholder="Explain the issue you're facing..."
                        placeholderTextColor="#888"
                        multiline
                        value={supportMsg}
                        onChangeText={setSupportMsg}
                    />
                    <TouchableOpacity
                        style={[styles.sendBtn, { opacity: supportMsg.trim() ? 1 : 0.5 }]}
                        onPress={handleSendSupport}
                        disabled={isSendingSupport || !supportMsg.trim()}
                    >
                        {isSendingSupport ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <ThemedText style={styles.sendBtnText}>Send Message</ThemedText>
                        )}
                    </TouchableOpacity>
                </View>
            </SettingsModal>

            {/* PRIVACY MODAL */}
            <SettingsModal
                visible={isPrivacyModalVisible}
                onClose={() => setIsPrivacyModalVisible(false)}
                title="Privacy & Security"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <ThemedText style={styles.privacyHeading}>Data Encryption</ThemedText>
                    <ThemedText style={styles.privacyPara}>Your bill data and profile info are synced using industry-standard Firebase security protocols.</ThemedText>

                    <ThemedText style={styles.privacyHeading}>Account Visibility</ThemedText>
                    <ThemedText style={styles.privacyPara}>Only members of your mutual groups can see your split balances. Your unique ID is public for invitation purposes.</ThemedText>

                    <ThemedText style={styles.privacyHeading}>Local Storage</ThemedText>
                    <ThemedText style={styles.privacyPara}>We store your basic identity locally to ensure offline access to your bills.</ThemedText>
                </View>
            </SettingsModal>

            {/* BROADCAST MODAL */}
            <SettingsModal
                visible={isBroadcastModalVisible}
                onClose={() => setIsBroadcastModalVisible(false)}
                title="Broadcast Announcement"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <ThemedText style={styles.modalLabel}>ANNOUNCEMENT TITLE</ThemedText>
                    <TextInput
                        style={[styles.modalArea, { height: 50, borderColor: isDark ? '#2C2C2E' : '#F2F2F7', color: isDark ? '#FFF' : '#000', marginBottom: 15 }]}
                        placeholder="e.g. Server Maintenance"
                        placeholderTextColor={isDark ? '#444' : '#CCC'}
                        value={broadcastTitle}
                        onChangeText={setBroadcastTitle}
                    />

                    <ThemedText style={styles.modalLabel}>MESSAGE CONTENT</ThemedText>
                    <TextInput
                        style={[styles.modalArea, { borderColor: isDark ? '#2C2C2E' : '#F2F2F7', color: isDark ? '#FFF' : '#000' }]}
                        placeholder="Write something to all users..."
                        placeholderTextColor={isDark ? '#444' : '#CCC'}
                        multiline
                        value={broadcastMsg}
                        onChangeText={setBroadcastMsg}
                    />

                    <TouchableOpacity
                        style={[styles.sendBtn, { marginTop: 20, backgroundColor: '#FF3B30' }]}
                        onPress={handleSendBroadcast}
                        disabled={isSendingBroadcast || !broadcastMsg.trim() || !broadcastTitle.trim()}
                    >
                        {isSendingBroadcast ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <ThemedText style={styles.sendBtnText}>Broadcast Now</ThemedText>
                        )}
                    </TouchableOpacity>

                    <ThemedText style={styles.infoNote}>
                        This message will be sent as a push notification and an in-app alert to all registered users. Use responsibly.
                    </ThemedText>
                </View>
            </SettingsModal>

            {/* AVATAR SELECTION MODAL */}
            <SettingsModal
                visible={isAvatarModalVisible}
                onClose={() => setIsAvatarModalVisible(false)}
                title="Choose Avatar"
                isDark={isDark}
            >
                <View style={styles.modalBody}>
                    <ThemedText style={styles.modalLabel}>DEFAULT AVATARS</ThemedText>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 15, justifyContent: 'center', marginBottom: 30 }}>
                        {DEFAULT_AVATARS.map((url, idx) => (
                            <TouchableOpacity
                                key={idx}
                                style={[styles.avatarOption, user.avatarUrl === url && styles.avatarOptionSelected]}
                                onPress={() => handleSelectDefaultAvatar(url)}
                            >
                                <Image source={{ uri: url }} style={styles.avatarOptionImage} />
                            </TouchableOpacity>
                        ))}
                    </View>

                    <ThemedText style={styles.modalLabel}>OR UPLOAD PHOTO</ThemedText>
                    <TouchableOpacity
                        style={[styles.sendBtn, { backgroundColor: '#007AFF' }]}
                        onPress={() => {
                            setIsAvatarModalVisible(false);
                            handlePickAvatar();
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <IconSymbol name="plus" size={20} color="#FFF" />
                            <ThemedText style={styles.sendBtnText}>Pick from Device</ThemedText>
                        </View>
                    </TouchableOpacity>
                </View>
            </SettingsModal>
            {isLoggingOut && (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }]}>
                    <ActivityIndicator size="large" color="#FFF" />
                    <ThemedText style={{ color: '#FFF', marginTop: 10, fontWeight: '600' }}>Signing out...</ThemedText>
                </View>
            )}
        </ThemedView>
    );
}

function SettingsModal({ visible, onClose, title, children, isDark }: { visible: boolean, onClose: () => void, title: string, children: React.ReactNode, isDark: boolean }) {
    return (
        <Modal visible={visible} transparent animationType="slide">
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={{ flex: 1 }}
            >
                <View style={styles.modalOverlay}>
                    <View style={[styles.sheetContent, { backgroundColor: Colors[isDark ? 'dark' : 'light'].surface, maxHeight: '90%' }]}>
                        <View style={styles.sheetHeader}>
                            <ThemedText style={styles.sheetTitle}>{title}</ThemedText>
                            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                                <IconSymbol name="plus" size={24} color={Colors[isDark ? 'dark' : 'light'].icon} style={{ transform: [{ rotate: '45deg' }] }} />
                            </TouchableOpacity>
                        </View>
                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                            {children}
                        </ScrollView>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

function StatBox({ label, value, color, isDark }: { label: string, value: string, color?: string, isDark: boolean }) {
    return (
        <View style={styles.statBox}>
            <ThemedText style={styles.statLabel}>{label}</ThemedText>
            <ThemedText style={[styles.statValue, color ? { color } : {}]}>{value}</ThemedText>
        </View>
    );
}

function SectionTitle({ title }: { title: string }) {
    return <ThemedText style={styles.sectionHeading}>{title}</ThemedText>;
}

function SettingsItem({ icon, label, color, isDark, onPress }: { icon: any, label: string, color: string, isDark: boolean, onPress: () => void }) {
    return (
        <TouchableOpacity style={styles.settingsRow} onPress={onPress}>
            <View style={[styles.iconSquare, { backgroundColor: color }]}>
                <IconSymbol name={icon} size={18} color="#FFF" />
            </View>
            <ThemedText style={styles.settingsLabel}>{label}</ThemedText>
            <IconSymbol name="chevron.right" size={14} color={isDark ? '#3A3A3C' : '#C7C7CC'} />
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    headerGradient: {
        width: '100%',
        borderBottomLeftRadius: 40,
        borderBottomRightRadius: 40,
    },
    headerContent: {
        paddingHorizontal: 25,
    },
    headerTopButtons: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
    },
    blurButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    mainContent: {
        paddingHorizontal: 20,
        marginTop: -100,
    },
    profileInfoCard: {
        borderRadius: 30,
        padding: 25,
        alignItems: 'center',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 15 },
                shadowOpacity: 0.1,
                shadowRadius: 25,
            },
            android: {
                elevation: 10,
            }
        })
    },
    avatarWrapper: {
        marginTop: -75,
        padding: 8,
        borderRadius: 65,
        borderWidth: 6,
    },
    avatarMain: {
        width: 110,
        height: 110,
        borderRadius: 55,
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarLetter: {
        fontSize: 40,
        fontWeight: '700',
        color: '#FFF',
        fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif-medium',
        includeFontPadding: false,
        textAlign: 'center',
        textAlignVertical: 'center',
        lineHeight: 40,
    },
    avatarImage: {
        width: 110,
        height: 110,
        borderRadius: 55,
    },
    editBadge: {
        position: 'absolute',
        bottom: 5,
        right: 5,
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#007AFF',
        borderWidth: 3,
        borderColor: '#FFF',
        justifyContent: 'center',
        alignItems: 'center',
    },
    nameSection: {
        alignItems: 'center',
        marginTop: 15,
    },
    displayName: {
        fontSize: 26,
        fontWeight: '800',
        fontFamily: Fonts.bold,
    },
    userIdBadge: {
        paddingHorizontal: 12,
        paddingVertical: 4,
        borderRadius: 20,
    },
    upiBadgeCompact: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
        maxWidth: width * 0.7,
        gap: 6,
    },
    upiTextCompact: {
        fontSize: 12,
        fontWeight: '600',
        color: '#4CD964',
        opacity: 0.9,
    },
    userIdText: {
        fontSize: 14,
        fontWeight: '700',
        letterSpacing: 0.5,
    },
    statsGrid: {
        flexDirection: 'row',
        width: '100%',
        marginTop: 25,
        paddingTop: 20,
        borderTopWidth: 1,
    },
    statBox: {
        flex: 1,
        alignItems: 'center',
    },
    statLabel: {
        fontSize: 10,
        fontWeight: '700',
        opacity: 0.4,
        letterSpacing: 1,
        marginBottom: 4,
    },
    statValue: {
        fontSize: 18,
        fontWeight: '800',
        fontFamily: Fonts.bold,
    },
    sectionHeading: {
        fontSize: 13,
        fontWeight: '800',
        opacity: 0.4,
        textTransform: 'uppercase',
        letterSpacing: 1.5,
        marginTop: 30,
        marginBottom: 12,
        marginLeft: 10,
    },
    menuBlock: {
        borderRadius: 24,
        overflow: 'hidden',
    },
    settingsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
    },
    iconSquare: {
        width: 36,
        height: 36,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 15,
    },
    settingsLabel: {
        flex: 1,
        fontSize: 16,
        fontWeight: '600',
    },
    logoutRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 30,
        padding: 18,
        borderRadius: 24,
    },
    logoutLabel: {
        flex: 1,
        fontSize: 16,
        fontWeight: '700',
        color: '#FF3B30',
    },
    appFooter: {
        alignItems: 'center',
        marginTop: 40,
    },
    footerBrand: {
        fontSize: 14,
        fontWeight: '900',
        letterSpacing: 4,
        opacity: 0.15,
    },
    footerVersion: {
        fontSize: 11,
        opacity: 0.3,
        marginTop: 5,
    },
    // Modal Styles
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'flex-end',
    },
    sheetContent: {
        borderTopLeftRadius: 32,
        borderTopRightRadius: 32,
        padding: 24,
        paddingBottom: 40,
        minHeight: 300,
    },
    sheetHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
    },
    sheetTitle: {
        fontSize: 20,
        fontWeight: '800',
    },
    closeBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: 'rgba(0,0,0,0.05)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalBody: {
        paddingVertical: 10,
    },
    modalLabel: {
        fontSize: 12,
        fontWeight: '800',
        opacity: 0.4,
        letterSpacing: 1,
        marginBottom: 10,
    },
    modalValue: {
        fontSize: 18,
        fontWeight: '600',
    },
    modalInput: {
        flex: 1,
        fontSize: 18,
        fontWeight: '600',
        paddingVertical: 8,
        borderBottomWidth: 1,
        marginRight: 10,
    },
    inputGroup: {
        marginBottom: 25,
    },
    accountHeader: {
        alignItems: 'center',
        marginBottom: 30,
    },
    modalSubtitle: {
        marginTop: 10,
        opacity: 0.5,
        fontSize: 14,
    },
    editBadgeSmall: {
        position: 'absolute',
        bottom: 0,
        right: 0,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: '#007AFF',
        borderWidth: 2,
        justifyContent: 'center',
        alignItems: 'center',
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    toggleRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 15,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(0,0,0,0.05)',
        marginBottom: 20,
    },
    settingMain: {
        fontSize: 16,
        fontWeight: '700',
    },
    settingSub: {
        fontSize: 12,
        opacity: 0.5,
        marginTop: 2,
    },
    toggleBtn: {
        width: 44,
        height: 24,
        borderRadius: 12,
        padding: 2,
    },
    toggleKnob: {
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: '#FFF',
    },
    logItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(0,0,0,0.02)',
    },
    logDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        marginRight: 12,
    },
    logText: {
        fontSize: 14,
        opacity: 0.7,
    },
    emptyLog: {
        textAlign: 'center',
        opacity: 0.3,
        marginVertical: 40,
    },
    themeOption: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 15,
        gap: 15,
    },
    themeLabel: {
        flex: 1,
        fontSize: 16,
        fontWeight: '600',
    },
    themeStatus: {
        fontSize: 14,
        color: '#007AFF',
        fontWeight: '600',
    },
    infoNote: {
        fontSize: 12,
        opacity: 0.4,
        marginTop: 20,
        textAlign: 'center',
        lineHeight: 18,
    },
    modalArea: {
        height: 120,
        borderWidth: 1,
        borderRadius: 16,
        padding: 15,
        fontSize: 16,
        textAlignVertical: 'top',
        marginBottom: 20,
    },
    sendBtn: {
        backgroundColor: '#007AFF',
        height: 56,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sendBtnText: {
        color: '#FFF',
        fontSize: 16,
        fontWeight: '700',
    },
    privacyHeading: {
        fontSize: 15,
        fontWeight: '800',
        marginTop: 20,
        marginBottom: 8,
    },
    privacyPara: {
        fontSize: 14,
        opacity: 0.6,
        lineHeight: 20,
    },
    labelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 5,
    },
    valueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },
    primarySaveBtn: {
        height: 56,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 10,
        width: '100%',
    },
    saveBtnText: {
        color: '#FFF',
        fontSize: 16,
        fontWeight: '800',
    },
    avatarOption: {
        width: 80,
        height: 80,
        borderRadius: 20,
        overflow: 'hidden',
        borderWidth: 3,
        borderColor: 'transparent',
    },
    avatarOptionSelected: {
        borderColor: '#007AFF',
    },
    avatarOptionImage: {
        width: '100%',
        height: '100%',
    }
});
