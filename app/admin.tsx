import React, { useEffect, useState } from 'react';
import {
    StyleSheet,
    View,
    ScrollView,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
    BackHandler,
    Platform,
    Image
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { authService } from '@/services/authService';
import { helpService } from '@/services/helpService';
import { UserSchema, HelpMessageSchema } from '@/services/schema';
import * as Haptics from 'expo-haptics';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useToast } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';

const ADMIN_ID = 'admin_21';

export default function AdminScreen() {
    const [users, setUsers] = useState<UserSchema[]>([]);
    const [messages, setMessages] = useState<HelpMessageSchema[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [activeTab, setActiveTab] = useState<'users' | 'help'>('users');
    const router = useRouter();
    const colorScheme = useColorScheme();
    const isDark = colorScheme === 'dark';
    const { showToast } = useToast();
    const { user: currentUser, isLoading: isAuthLoading } = useAuth();

    // Check access once auth context has finished loading
    useEffect(() => {
        if (isAuthLoading) return; // wait for auth to resolve
        if (currentUser?.id === ADMIN_ID) {
            setIsAuthorized(true);
            loadUsers();
        } else {
            setIsAuthorized(false);
            setIsLoading(false);
            showToast('Access Denied', 'error');
            router.replace('/');
        }
    }, [isAuthLoading, currentUser]);

    useEffect(() => {
        if (isAuthorized && activeTab === 'help') {
            const unsubscribe = helpService.subscribeToMessages(setMessages);
            return () => unsubscribe();
        }
    }, [isAuthorized, activeTab]);

    // Fix #5: hardware back button navigates back
    useEffect(() => {
        const handler = BackHandler.addEventListener('hardwareBackPress', () => {
            router.back();
            return true;
        });
        return () => handler.remove();
    }, []);

    const loadUsers = async () => {
        try {
            setIsLoading(true);
            const allUsers = await authService.getAllUsers();
            setUsers(allUsers);
        } catch (e) {
            showToast('Failed to load users', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteUser = (userId: string, userName: string) => {
        if (userId === ADMIN_ID) {
            showToast('Cannot delete the admin account', 'error');
            return;
        }

        Alert.alert(
            'Delete User',
            `Are you sure you want to delete ${userName} (@${userId})? This action cannot be undone.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                            await authService.deleteUser(userId);
                            setUsers(users.filter(u => u.id !== userId));
                            showToast('User deleted successfully', 'success');
                        } catch (e) {
                            showToast('Failed to delete user', 'error');
                        }
                    }
                }
            ]
        );
    };

    const handleResolveMessage = async (id: string) => {
        try {
            await helpService.resolveMessage(id);
            showToast('Message resolved', 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to resolve message', 'error');
        }
    };

    const handleDeleteMessage = (id: string) => {
        Alert.alert('Delete Message', 'Are you sure?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                    await helpService.deleteMessage(id);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }
            }
        ]);
    };

    if (isLoading && !isAuthorized) {
        return (
            <View style={[styles.container, { backgroundColor: isDark ? '#000' : '#F8F9FA', justifyContent: 'center' }]}>
                <ActivityIndicator size="large" color="#FF3B30" />
            </View>
        );
    }

    if (!isAuthorized) return null;

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#000' : '#F8F9FA' }]}>
            <View style={styles.header}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Image
                        source={require('@/assets/images/logo.png')}
                        style={{ width: 32, height: 32, marginRight: 10, borderRadius: 16 }}
                        resizeMode="cover"
                    />
                    <View>
                        <ThemedText style={styles.adminBadge}>SYSTEM CONTROL</ThemedText>
                        <ThemedText type="title" style={styles.title}>Admin Panel</ThemedText>
                    </View>
                </View>
                <TouchableOpacity
                    onPress={() => router.back()}
                    style={[styles.refreshBtn, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}
                >
                    <IconSymbol name="chevron.left" size={20} color="#007AFF" />
                </TouchableOpacity>
            </View>

            <View style={styles.tabBar}>
                <TouchableOpacity
                    style={[styles.tab, activeTab === 'users' && styles.activeTab]}
                    onPress={() => setActiveTab('users')}
                >
                    <ThemedText style={[styles.tabText, activeTab === 'users' && styles.activeTabText]}>Users</ThemedText>
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.tab, activeTab === 'help' && styles.activeTab]}
                    onPress={() => setActiveTab('help')}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <ThemedText style={[styles.tabText, activeTab === 'help' && styles.activeTabText]}>Help</ThemedText>
                        {messages.filter(m => m.status === 'PENDING').length > 0 && (
                            <View style={styles.badge}>
                                <ThemedText style={styles.badgeText}>{messages.filter(m => m.status === 'PENDING').length}</ThemedText>
                            </View>
                        )}
                    </View>
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {activeTab === 'users' ? (
                    <>
                        <View style={styles.statsOverview}>
                            <View style={[styles.statCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                                <ThemedText style={styles.statLabel}>TOTAL USERS</ThemedText>
                                <ThemedText style={styles.statValue}>{users.length}</ThemedText>
                            </View>
                        </View>

                        {users.length === 0 ? (
                            <View style={styles.emptyState}>
                                <IconSymbol name="person.crop.circle.badge.exclamationmark" size={48} color={isDark ? '#3A3A3C' : '#C7C7CC'} />
                                <ThemedText style={styles.emptyText}>No users found in database.</ThemedText>
                            </View>
                        ) : (
                            users.map((user) => (
                                <View key={user.id} style={[styles.userCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                                    <View style={[styles.avatar, { backgroundColor: user.avatarColor || '#007AFF' }]}>
                                        <ThemedText style={styles.avatarText}>{user.name?.charAt(0).toUpperCase() || '?'}</ThemedText>
                                    </View>
                                    <View style={styles.userInfo}>
                                        <ThemedText style={styles.userName}>{user.name}</ThemedText>
                                        <ThemedText style={styles.userId}>@{user.id}</ThemedText>
                                        <ThemedText style={styles.deviceInfo}>Device: {user.deviceId}</ThemedText>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.deleteBtn}
                                        onPress={() => handleDeleteUser(user.id, user.name)}
                                    >
                                        <IconSymbol name="trash.fill" size={20} color="#FF3B30" />
                                    </TouchableOpacity>
                                </View>
                            ))
                        )}
                    </>
                ) : (
                    <>
                        {messages.length === 0 ? (
                            <View style={styles.emptyState}>
                                <IconSymbol name="questionmark.circle.fill" size={48} color={isDark ? '#3A3A3C' : '#C7C7CC'} />
                                <ThemedText style={styles.emptyText}>No support requests.</ThemedText>
                            </View>
                        ) : (
                            messages.map((item) => (
                                <View key={item.id} style={[styles.userCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF', flexDirection: 'column', alignItems: 'flex-start' }]}>
                                    <View style={{ flexDirection: 'row', width: '100%', justifyContent: 'space-between', marginBottom: 10 }}>
                                        <View>
                                            <ThemedText style={styles.userName}>{item.contactInfo}</ThemedText>
                                            <ThemedText style={styles.userId}>{item.userId ? `@${item.userId}` : 'Guest'}</ThemedText>
                                        </View>
                                        <View style={[styles.statusBadge, { backgroundColor: item.status === 'PENDING' ? '#FF950020' : '#4CD96420' }]}>
                                            <ThemedText style={{ color: item.status === 'PENDING' ? '#FF9500' : '#4CD964', fontSize: 10, fontWeight: '800' }}>{item.status}</ThemedText>
                                        </View>
                                    </View>
                                    <ThemedText style={{ marginBottom: 15, opacity: 0.8 }}>{item.message}</ThemedText>
                                    <View style={{ flexDirection: 'row', width: '100%', justifyContent: 'flex-end' }}>
                                        {item.status === 'PENDING' && (
                                            <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#4CD964' }]} onPress={() => handleResolveMessage(item.id)}>
                                                <IconSymbol name="checkmark" size={16} color="#FFF" />
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#FF3B30', marginLeft: 10 }]} onPress={() => handleDeleteMessage(item.id)}>
                                            <IconSymbol name="trash.fill" size={16} color="#FFF" />
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            ))
                        )}
                    </>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 15,
    },
    adminBadge: { fontSize: 10, fontWeight: '800', color: '#FF3B30', letterSpacing: 1, marginBottom: 4 },
    title: { fontSize: 28, fontWeight: '800' },
    refreshBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
    scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
    statsOverview: { marginBottom: 20 },
    statCard: { padding: 20, borderRadius: 24, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10 },
    statLabel: { fontSize: 12, fontWeight: '700', opacity: 0.5, letterSpacing: 1 },
    statValue: { fontSize: 32, fontWeight: '900', color: '#FF3B30', marginTop: 5 },
    emptyState: { alignItems: 'center', marginTop: 60, opacity: 0.5 },
    emptyText: { marginTop: 10, fontWeight: '600' },
    tabBar: {
        flexDirection: 'row',
        paddingHorizontal: 20,
        marginBottom: 20,
        gap: 10
    },
    tab: {
        paddingVertical: 8,
        paddingHorizontal: 20,
        borderRadius: 20,
        backgroundColor: '#E9E9EB',
    },
    activeTab: {
        backgroundColor: '#007AFF',
    },
    tabText: {
        fontWeight: '700',
        fontSize: 14,
        color: '#8E8E93'
    },
    activeTabText: {
        color: '#FFF'
    },
    badge: {
        backgroundColor: '#FF3B30',
        borderRadius: 10,
        minWidth: 18,
        height: 18,
        justifyContent: 'center',
        alignItems: 'center',
        marginLeft: 6,
        paddingHorizontal: 4
    },
    badgeText: {
        color: '#FFF',
        fontSize: 10,
        fontWeight: '900'
    },
    userCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        borderRadius: 24,
        marginBottom: 12,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 8
    },
    avatar: { width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center' },
    avatarText: { color: '#FFF', fontSize: 20, fontWeight: '800' },
    userInfo: { flex: 1, marginLeft: 15 },
    userName: { fontSize: 17, fontWeight: '700' },
    userId: { fontSize: 14, opacity: 0.5, fontWeight: '600' },
    deviceInfo: { fontSize: 10, opacity: 0.3, marginTop: 4 },
    deleteBtn: { padding: 10 },
    statusBadge: {
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 10,
    },
    actionBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
    }
});
