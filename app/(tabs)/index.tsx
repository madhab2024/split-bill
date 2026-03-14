import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  TouchableOpacity,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Alert,
  Modal,
  Dimensions,
  Image,
  ActivityIndicator,
  Share,
  LayoutAnimation,
  UIManager,
} from 'react-native';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import * as ImagePicker from 'expo-image-picker';
import { cloudinaryService } from '@/services/cloudinaryService';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { AnimatedExpandable } from '@/components/ui/animated-expandable';
import { AnimatedCheckbox, AnimatedRadio } from '@/components/ui/animated-checkbox';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Shadows } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { groupService, Group } from '@/services/groupService';
import { authService } from '@/services/authService';
import { UserSchema, GroupMemberSchema, ExpenseSchema } from '@/services/schema';
import { notificationService } from '@/services/notificationService';
import { expenseService } from '@/services/expenseService';
import { useAuth } from '@/context/AuthContext';
import { helpService } from '@/services/helpService';
import { useToast } from '@/components/ui/toast';
import { personalExpenseService } from '@/services/personalExpenseService';
import { contactService } from '@/services/contactService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width, height } = Dimensions.get('window');

const DEFAULT_GROUP_ICONS = [
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772305297/download_7_jv3dpz.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772305296/images_3_raxl7w.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772305296/images_4_ght546.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772305296/download_8_op7gxk.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772305297/download_9_tryetw.jpg',
];

export default function HomeScreen() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [exitedGroups, setExitedGroups] = useState<Group[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const { showToast } = useToast();
  const [groupSearchTerm, setGroupSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | 'Recent' | 'Owe' | 'Owed'>('All');
  const [groupBalances, setGroupBalances] = useState<{ [groupId: string]: { toReceive: number, toPay: number } }>({});
  const [currentTime, setCurrentTime] = useState(new Date());

  // Group Management States
  const [isGroupInfoVisible, setIsGroupInfoVisible] = useState(false);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDescription, setEditGroupDescription] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [canMembersInvite, setCanMembersInvite] = useState(false);
  const [isUploadingGroupIcon, setIsUploadingGroupIcon] = useState(false);
  const [newGroupIconUrl, setNewGroupIconUrl] = useState<string | null>(null);

  // Identity States
  const { user: currentUser, login, setUser: setAuthUser, isLoading: isAuthLoading } = useAuth();
  const [isOnboardingVisible, setIsOnboardingVisible] = useState(false);
  const [tempUserName, setTempUserName] = useState('');
  const [tempUserId, setTempUserId] = useState('');
  const [tempEmail, setTempEmail] = useState('');
  const [isIdAvailable, setIsIdAvailable] = useState<boolean | null>(null);
  const [isCheckingId, setIsCheckingId] = useState(false);

  // Search User States
  const [isInviteSearchVisible, setIsInviteSearchVisible] = useState(false);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<UserSchema[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSyncingContacts, setIsSyncingContacts] = useState(false);
  const [sessionInvitedUsers, setSessionInvitedUsers] = useState<UserSchema[]>([]);
  const [sessionDiscoveredUsers, setSessionDiscoveredUsers] = useState<UserSchema[]>([]);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);

  // Expense States
  interface BillItem {
    id: string;
    amount: string;
    subject: string;
    splitType: 'SELECTED' | 'SPLIT' | 'EQUAL';
    singleOwerId?: string;      // For SELECTED mode
    selectedOwerIds: string[];  // For EQUAL mode (checked members)
    includeMe: boolean;         // For EQUAL mode: whether my share is part of the divisor
    splits: { [userId: string]: string }; // For SPLIT % mode
  }

  const [billItems, setBillItems] = useState<BillItem[]>([
    { id: '1', amount: '', subject: '', splitType: 'SELECTED', selectedOwerIds: [], includeMe: true, splits: {} }
  ]);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [isSubmittingExpense, setIsSubmittingExpense] = useState(false);

  const { joinGroupId } = useLocalSearchParams<{ joinGroupId: string }>();

  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  // Fix #1: default to 'login' for returning users, 'signup' for new devices
  const [onboardingMode, setOnboardingMode] = useState<'signup' | 'login'>('signup');
  const [isTransferAdminModalVisible, setIsTransferAdminModalVisible] = useState(false);
  const [selectedNewAdminId, setSelectedNewAdminId] = useState<string | null>(null);

  // Help States
  const [isHelpModalVisible, setIsHelpModalVisible] = useState(false);
  const [helpContact, setHelpContact] = useState('');
  const [helpMessage, setHelpMessage] = useState('');
  const [isSendingHelp, setIsSendingHelp] = useState(false);
  const [isUpdatingGroup, setIsUpdatingGroup] = useState(false);
  const [isExitingGroup, setIsExitingGroup] = useState(false);
  const [payingMemberId, setPayingMemberId] = useState<string | null>(null);

  // 1. Initial Identity Check & Tab Focus Reset
  useFocusEffect(
    React.useCallback(() => {
      // Ensure we always land on the groups list when focusing this tab
      setActiveGroupId(null);

      if (!isAuthLoading) {
        if (!currentUser) {
          // Fix #1: check if this device has ever logged in before
          AsyncStorage.getItem('@has_logged_in_before').then(val => {
            setOnboardingMode(val === 'true' ? 'login' : 'signup');
          });
          setIsOnboardingVisible(true);
          setIsLoading(false);
        } else {
          setIsOnboardingVisible(false);
          // Mark that this device has logged in before
          AsyncStorage.setItem('@has_logged_in_before', 'true');
          handleSyncContacts(true);
        }
      }
    }, [currentUser, isAuthLoading])
  );

  // 2. Fetch Groups for User
  useEffect(() => {
    if (!currentUser) return;
    setIsLoading(true);
    const unsubscribeActive = groupService.subscribeToUserGroups(currentUser.id, (fetchedGroups) => {
      setGroups(fetchedGroups);
      setIsLoading(false);
    });

    const unsubscribeExited = groupService.subscribeToExitedGroups(currentUser.id, (fetchedGroups) => {
      setExitedGroups(fetchedGroups);
    });

    return () => {
      unsubscribeActive();
      unsubscribeExited();
    };
  }, [currentUser]);

  // 4. Auto-sync contacts when opening invite modal
  useEffect(() => {
    if (isInviteSearchVisible && currentUser) {
      handleSyncContacts(true);
    } else if (!isInviteSearchVisible) {
      // Clear search term and results when modal closes for a clean reopen
      setUserSearchTerm('');
      setSearchResults([]);
    }
  }, [isInviteSearchVisible]);

  const [notifications, setNotifications] = useState<any[]>([]);

  // 3. Subscribe to Notifications
  useEffect(() => {
    if (!currentUser) return;
    const unsubscribe = notificationService.subscribeToNotifications(currentUser.id, (notifs) => {
      setNotifications(notifs);
    });
    return () => unsubscribe();
  }, [currentUser]);

  // Member profile cache: userId -> UserSchema
  const [memberProfiles, setMemberProfiles] = useState<{ [id: string]: UserSchema }>({});

  // Fetch full profiles for members of active group
  useEffect(() => {
    if (!activeGroupId) return;
    const activeGroup = groups.find(g => g.id === activeGroupId) || exitedGroups.find(g => g.id === activeGroupId);
    if (!activeGroup) return;

    const memberIds = activeGroup.members.map(m => m.id);
    // Fetch profiles not yet in cache
    const toFetch = memberIds.filter(id => !memberProfiles[id]);
    if (toFetch.length === 0) return;

    Promise.all(
      toFetch.map(id =>
        authService.login(id).catch(() => null) // reuse login to fetch profile
      )
    ).then(profiles => {
      const map: typeof memberProfiles = {};
      profiles.forEach(p => { if (p) map[p.id] = p; });
      setMemberProfiles(prev => ({ ...prev, ...map }));
    });
  }, [activeGroupId, groups, exitedGroups]);

  // Reusable avatar component
  const UserAvatar = ({ userId, name, size = 40, radius = 14 }: { userId: string; name: string; size?: number; radius?: number }) => {
    const profile = memberProfiles[userId];
    if (profile?.avatarUrl) {
      return (
        <Image
          source={{ uri: profile.avatarUrl }}
          style={{ width: size, height: size, borderRadius: radius }}
        />
      );
    }
    return (
      <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: profile?.avatarColor || '#007AFF', justifyContent: 'center', alignItems: 'center' }}>
        <ThemedText style={{ color: '#FFF', fontSize: size * 0.4, fontWeight: '700' }}>{name.charAt(0).toUpperCase()}</ThemedText>
      </View>
    );
  };

  const [expenses, setExpenses] = useState<ExpenseSchema[]>([]);
  const [expandedExpenseKey, setExpandedExpenseKey] = useState<string | null>(null);

  // Issue #6: group date/month filter
  const [groupFilterMode, setGroupFilterMode] = useState<'smart' | 'all'>('smart');
  const [groupFilterMonth, setGroupFilterMonth] = useState<number>(new Date().getMonth());
  const [groupFilterYear] = useState<number>(new Date().getFullYear());

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];


  const startEditExpense = (expense: ExpenseSchema) => {
    setEditingBillId(expense.id);
    setBillItems([{
      id: '1',
      amount: expense.amount,
      subject: expense.subject,
      splitType: 'SELECTED',
      singleOwerId: expense.owedById,
      selectedOwerIds: [],
      includeMe: true,
      splits: {}
    }]);
    setIsExpenseModalVisible(true);
  };

  // 3. Fetch Balances for All Groups
  useEffect(() => {
    if (!currentUser || groups.length === 0) return;

    const fetchedBalances: typeof groupBalances = {};
    let completed = 0;

    groups.forEach(group => {
      expenseService.subscribeToGroupExpenses(group.id, currentUser.id, (groupExpenses) => {
        const summary = expenseService.getSummaryForUser(groupExpenses, currentUser.id);
        fetchedBalances[group.id] = summary;
        completed++;
        if (completed === groups.length) {
          setGroupBalances({ ...fetchedBalances });
        }
      });
    });
  }, [groups, currentUser]);

  const getGreeting = () => {
    const hour = currentTime.getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const getLastExpenseText = (groupId: string) => {
    // In a real app, we'd have a 'lastExpenseAt' timestamp on the group object.
    // For now, we'll return a placeholder or look at the most recent expense if loaded.
    return '2 days ago';
  };

  const filteredGroups = groups.filter(g => {
    const matchesSearch = g.name.toLowerCase().includes(groupSearchTerm.toLowerCase());
    if (!matchesSearch) return false;

    const balance = groupBalances[g.id] || { toReceive: 0, toPay: 0 };
    if (activeFilter === 'Owe') return balance.toPay > 0;
    if (activeFilter === 'Owed') return balance.toReceive > 0;
    return true;
  });

  const filteredExitedGroups = exitedGroups.filter(g => {
    const matchesSearch = g.name.toLowerCase().includes(groupSearchTerm.toLowerCase());
    if (!matchesSearch) return false;

    // For exited groups, maybe we just show all matches
    return true;
  });

  // 4. Fetch Expenses for Active Group
  useEffect(() => {
    if (!activeGroupId) {
      setExpenses([]);
      return;
    }
    if (!currentUser) return;
    const unsubscribe = expenseService.subscribeToGroupExpenses(activeGroupId, currentUser.id, (fetchedExpenses) => {
      setExpenses(fetchedExpenses);
    });
    return () => unsubscribe();
  }, [activeGroupId]);

  // Reset session lists when search modal closes
  useEffect(() => {
    if (!isInviteSearchVisible) {
      setSessionInvitedUsers([]);
      setSessionDiscoveredUsers([]);
      setInvitingUserId(null);
    }
  }, [isInviteSearchVisible]);

  const addAnotherItem = () => {
    setBillItems([...billItems, {
      id: Math.random().toString(),
      amount: '',
      subject: '',
      splitType: 'SELECTED',
      singleOwerId: undefined,
      selectedOwerIds: [],
      includeMe: true,
      splits: {}
    }]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const removeItem = (id: string) => {
    if (billItems.length > 1) {
      setBillItems(billItems.filter(item => item.id !== id));
      Haptics.selectionAsync();
    }
  };

  const updateItem = (id: string, updates: Partial<BillItem>) => {
    setBillItems(billItems.map(item => item.id === id ? { ...item, ...updates } : item));
  };

  const updateSplit = (itemId: string, userId: string, percentage: string) => {
    setBillItems(billItems.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          splits: { ...item.splits, [userId]: percentage }
        };
      }
      return item;
    }));
  };

  // Username availability check
  useEffect(() => {
    if (tempUserId.length < 3) {
      setIsIdAvailable(null);
      return;
    }
    const timer = setTimeout(async () => {
      setIsCheckingId(true);
      const available = await authService.isUsernameAvailable(tempUserId);
      setIsIdAvailable(available);
      setIsCheckingId(false);
    }, 500);
    return () => clearTimeout(timer);
  }, [tempUserId, onboardingMode]);

  // Welcome email - fire and forget, never blocks signup
  const sendWelcomeEmail = async (name: string, email: string) => {
    if (!email || !email.includes('@')) return;
    try {
      const response = await fetch('http://65.2.63.147:5678/webhook/welcome-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email }),
      });
      const data = await response.json();
      console.log('✉️ Welcome email sent:', data);
    } catch (error) {
      console.log('✉️ Welcome email failed (non-critical):', error);
    }
  };

  const handleOnboardingSubmit = async () => {
    console.log("🚀 [UI] Onboarding submit triggered. Mode:", onboardingMode);
    setIsLoading(true);
    if (onboardingMode === 'login') {
      if (!tempUserId.trim()) {
        showToast('Please enter your unique ID', 'error');
        setIsLoading(false);
        return;
      }
      try {
        console.log("🚀 [UI] Calling login for:", tempUserId);
        await login(tempUserId);
        console.log("🚀 [UI] Login success!");
        setIsOnboardingVisible(false);
        setIsLoading(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (e: any) {
        setIsLoading(false);
        showToast(e.message || 'Failed to login', 'error');
      }
      return;
    }

    if (!tempUserName.trim() || !tempUserId.trim()) {
      showToast('Please enter both name and unique ID', 'error');
      setIsLoading(false);
      return;
    }
    if (!isIdAvailable) {
      showToast('This unique ID is already taken', 'error');
      setIsLoading(false);
      return;
    }

    try {
      console.log("🚀 [UI] Calling setUser (signup) for:", tempUserId);
      await setAuthUser(tempUserId, tempUserName, tempEmail.trim() || undefined);
      console.log("🚀 [UI] Signup success!");

      // Send welcome email in background (non-blocking)
      if (tempEmail.trim()) sendWelcomeEmail(tempUserName.trim(), tempEmail.trim());

      // The context update will trigger the useEffect to set isOnboardingVisible(false)
      if (joinGroupId && currentUser) {
        await groupService.joinGroup(joinGroupId, currentUser.id, currentUser.name);
        setActiveGroupId(joinGroupId);
      }
      setIsOnboardingVisible(false);
      setIsLoading(false);
      setTempEmail('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setIsLoading(false);
      showToast('Failed to save identity', 'error');
    }
  };

  const handleSearch = async (term: string) => {
    setUserSearchTerm(term);
    if (term.length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const results = await authService.searchUsers(term);
      // Filter out users already in the group
      const activeGroup = groups.find(g => g.id === activeGroupId);
      const members = activeGroup?.members || [];
      const memberIds = new Set(members.map(m => m.id));
      const filteredResults = results.filter(u => !memberIds.has(u.id));

      setSearchResults(filteredResults);

      // Update session discovered users (keep them visible even if search term changes)
      setSessionDiscoveredUsers(prev => {
        const existingIds = new Set(prev.map(u => u.id));
        const newOnes = filteredResults.filter(u => !existingIds.has(u.id));
        return [...prev, ...newOnes];
      });
    } catch (e) {
      console.error("Search error:", e);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSyncContacts = async (silent = false) => {
    if (isSyncingContacts) return;

    if (Platform.OS === 'web') {
      if (!silent) showToast('Contact sync is only available on mobile devices', 'info');
      return;
    }

    // Check permissions silently first
    const { status } = await contactService.getPermissionsStatus();
    if (status !== 'granted' && silent) return;

    // If we have nothing in state yet, try loading from cache first to avoid layout jump
    if (sessionDiscoveredUsers.length === 0) {
      await loadContactCache();
    }

    setIsSyncingContacts(true);
    try {
      const matchedUsers = await contactService.syncContacts();
      if (matchedUsers.length > 0) {
        // Cache them for next time
        await AsyncStorage.setItem(`@synced_contacts_${currentUser?.id}`, JSON.stringify(matchedUsers));

        // Filter out users already in the group
        const activeGroup = groups.find(g => g.id === activeGroupId);
        const members = activeGroup?.members || [];
        const memberIds = new Set(members.map(m => m.id));
        const filteredResults = matchedUsers.filter(u => !memberIds.has(u.id));

        if (filteredResults.length > 0) {
          if (!silent) {
            showToast(`Found ${filteredResults.length} users from your contacts!`, 'success');
          }

          setSessionDiscoveredUsers(prev => {
            const existingIds = new Set(prev.map(u => u.id));
            const newOnes = filteredResults.filter(u => !existingIds.has(u.id));
            if (newOnes.length === 0) return prev;
            return [...newOnes, ...prev];
          });

          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } else if (!silent) {
          showToast('All matching contacts are already members', 'info');
        }
      } else if (!silent) {
        showToast('No registered users found in your contacts', 'info');
      }
    } catch (e) {
      if (!silent) showToast('Failed to sync contacts', 'error');
    } finally {
      setIsSyncingContacts(false);
    }
  };

  // 5. Load cached contacts on modal open or mount
  const loadContactCache = async () => {
    if (!currentUser) return;
    try {
      const cached = await AsyncStorage.getItem(`@synced_contacts_${currentUser.id}`);
      if (cached) {
        const matched = JSON.parse(cached) as UserSchema[];
        setSessionDiscoveredUsers(prev => {
          const existingIds = new Set(prev.map(u => u.id));
          const newOnes = matched.filter(u => !existingIds.has(u.id));
          if (newOnes.length === 0) return prev;
          return [...newOnes, ...prev];
        });
      }
    } catch (e) {
      console.warn("Error loading contact cache:", e);
    }
  };

  useEffect(() => {
    loadContactCache();
  }, [currentUser]);

  const sendInvite = async (userToInvite: UserSchema) => {
    const activeGroup = groups.find(g => g.id === activeGroupId);
    if (!currentUser || !activeGroup || invitingUserId) return;

    try {
      setInvitingUserId(userToInvite.id);
      await notificationService.sendInvite(
        currentUser.id,
        currentUser.name,
        userToInvite.id,
        activeGroup.id,
        activeGroup.name
      );
      setSessionInvitedUsers(prev => {
        if (prev.find(u => u.id === userToInvite.id)) return prev;
        return [userToInvite, ...prev];
      });
      showToast(`Invitation sent to ${userToInvite.name}`, 'success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      showToast('Failed to send invitation', 'error');
    } finally {
      setInvitingUserId(null);
    }
  };

  const shareInvite = async () => {
    const activeGroup = groups.find(g => g.id === activeGroupId);
    if (!activeGroup || !activeGroupId) return;
    const inviteUrl = Linking.createURL('join', { queryParams: { groupId: activeGroupId } });
    try {
      await Share.share({
        message: `Split the bill with me in "${activeGroup.name}"! Click here to join: ${inviteUrl}`,
        title: 'Invite to Split Bill'
      });
    } catch (e) {
      showToast('Failed to share invite link', 'error');
    }
  };

  const addNewGroup = async () => {
    if (!newGroupName.trim() || !currentUser || isCreatingGroup) {
      if (!newGroupName.trim()) showToast('Please enter a group name', 'error');
      return;
    }
    try {
      setIsCreatingGroup(true);
      const randomGroupIcon = DEFAULT_GROUP_ICONS[Math.floor(Math.random() * DEFAULT_GROUP_ICONS.length)];
      const newId = await groupService.createGroup(newGroupName, currentUser.id, currentUser.name, newGroupDescription, newGroupIconUrl || randomGroupIcon);

      // Cleanup Modal
      setNewGroupName('');
      setNewGroupDescription('');
      setNewGroupIconUrl(null);
      setIsModalVisible(false);

      // Transition to group view + invite screen
      setActiveGroupId(newId);
      setIsInviteSearchVisible(true);

      showToast('Group created! Add your friends now.', 'success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      showToast('Failed to create group', 'error');
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const [isExpenseModalVisible, setIsExpenseModalVisible] = useState(false);

  const handleAddExpense = async () => {
    const activeGroup = groups.find(g => g.id === activeGroupId);
    if (!currentUser || !activeGroupId || !activeGroup) return;

    // Validation
    for (const item of billItems) {
      if (!item.amount || !item.subject) {
        showToast(`Please fill subject and amount for "${item.subject || 'item'}"`, 'error');
        return;
      }
      if (item.splitType === 'SELECTED' && !item.singleOwerId) {
        showToast(`Please select who owes for "${item.subject}"`, 'error');
        return;
      }
      if (item.splitType === 'EQUAL' && item.selectedOwerIds.length === 0) {
        showToast(`Please select members to split with for "${item.subject}"`, 'error');
        return;
      }
      if (item.splitType === 'SPLIT') {
        const totalPct = Object.values(item.splits).reduce((sum, val) => sum + (parseFloat(val) || 0), 0);
        if (totalPct > 100.1) {
          showToast(`Percentages for "${item.subject}" cannot exceed 100%`, 'error');
          return;
        }
      }
    }

    try {
      setIsSubmittingExpense(true);

      if (editingBillId) {
        // Handle Edit (Just the first item)
        const item = billItems[0];
        await expenseService.updateExpense(editingBillId, item.amount, item.subject);
      } else {
        // Existing Create Logic
        for (const item of billItems) {
          const itemAmount = parseFloat(item.amount);
          let totalOwedByOthers = 0;

          // 1. Calculate and send expenses to others
          if (item.splitType === 'SELECTED') {
            // Single person owes the full amount
            const ower = activeGroup.members.find(m => m.id === item.singleOwerId);
            if (ower && ower.id !== currentUser.id) {
              totalOwedByOthers = itemAmount;
              await expenseService.addExpense(
                activeGroupId,
                activeGroup.name,
                currentUser.id,
                currentUser.name,
                ower.id,
                ower.name,
                item.amount,
                item.subject,
                'PRIVATE'
              );
            }
          } else if (item.splitType === 'SPLIT') {
            for (const member of activeGroup.members) {
              if (member.id === currentUser.id) continue;
              const pct = parseFloat(item.splits[member.id] || '0');
              if (pct > 0) {
                const shareAmount = parseFloat((itemAmount * (pct / 100)).toFixed(2));
                totalOwedByOthers += shareAmount;
                await expenseService.addExpense(
                  activeGroupId,
                  activeGroup.name,
                  currentUser.id,
                  currentUser.name,
                  member.id,
                  member.name,
                  shareAmount.toString(),
                  `${item.subject} (${pct}%)`,
                  'PRIVATE'
                );
              }
            }
          } else if (item.splitType === 'EQUAL') {
            // Split equally among selected members, optionally including self
            const selectedMembers = activeGroup.members.filter(m => item.selectedOwerIds.includes(m.id));
            const divisor = item.includeMe ? selectedMembers.length + 1 : selectedMembers.length;
            const shareAmount = parseFloat((itemAmount / Math.max(divisor, 1)).toFixed(2));
            for (const member of selectedMembers) {
              if (member.id === currentUser.id) continue;
              totalOwedByOthers += shareAmount;
              await expenseService.addExpense(
                activeGroupId,
                activeGroup.name,
                currentUser.id,
                currentUser.name,
                member.id,
                member.name,
                shareAmount.toString(),
                `${item.subject} (Split All)`,
                'PUBLIC'
              );
            }
          }

          // 2. Log to Personal Tracker
          const myShare = parseFloat((itemAmount - totalOwedByOthers).toFixed(2));

          // Log the part I lent
          if (totalOwedByOthers > 0) {
            await personalExpenseService.addExpense(
              currentUser.id,
              totalOwedByOthers,
              `Lent for: ${item.subject}`,
              'SPEND'
            );
          }

          // Log my own share (the "neglected" part)
          if (myShare > 0) {
            await personalExpenseService.addExpense(
              currentUser.id,
              myShare,
              `My share: ${item.subject}`,
              'SPEND'
            );
          }
        }
      }

      setBillItems([{ id: '1', amount: '', subject: '', splitType: 'SELECTED', singleOwerId: undefined, selectedOwerIds: [], includeMe: true, splits: {} }]);
      setEditingBillId(null);
      setIsExpenseModalVisible(false);
      setIsSubmittingExpense(false);
      showToast(editingBillId ? 'Bill updated successfully!' : 'Bill created successfully!', 'success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setIsSubmittingExpense(false);
      showToast('Failed to handle expenses', 'error');
    }
  };

  const handleMemberPay = async (memberId: string, memberName: string, amount: number) => {
    if (amount >= 0) return; // Only pay if you owe
    if (payingMemberId) return; // Prevent double tap
    const absAmount = Math.abs(amount);

    try {
      setPayingMemberId(memberId);

      // 1. Fetch member profile to get UPI ID
      const results = await authService.searchUsers(memberId);
      const member = results.find(u => u.id === memberId);
      const upiId = member?.upiId;

      if (!upiId) {
        Alert.alert('UPI ID Missing', `${memberName} hasn't added their UPI ID yet. You can still mark transactions as paid manually.`, [
          { text: 'OK' }
        ]);
        return;
      }

      // 2. Open UPI
      const url = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(memberName)}&am=${absAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Settling ${activeGroup?.name || 'Group'}`)}`;
      const canOpen = await Linking.canOpenURL(url);

      if (canOpen) {
        await Linking.openURL(url);
        showToast(`Launching payment to ${memberName}`, 'info');
      } else {
        Alert.alert('No UPI Apps', 'Could not open UPI apps. Please pay manually and use the "Settle" button in transactions.');
      }
    } catch (e) {
      showToast('Failed to start payment', 'error');
    } finally {
      setPayingMemberId(null);
    }
  };

  const deleteExpense = (id: string) => {
    Alert.alert('Delete', 'Delete this transaction?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await expenseService.deleteExpense(id);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }
    ]);
  };

  const handlePickGroupIcon = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0].uri) {
      setIsUploadingGroupIcon(true);
      try {
        const imageUrl = await cloudinaryService.uploadImage(result.assets[0].uri, 'groups');
        setNewGroupIconUrl(imageUrl);
        showToast('Icon uploaded!', 'success');
      } catch (error: any) {
        showToast(error.message || 'Failed to upload icon', 'error');
      } finally {
        setIsUploadingGroupIcon(false);
      }
    }
  };

  const handleExitGroupPress = async () => {
    if (!currentUser || !activeGroup) return;

    // Check for pending expenses
    const hasPending = await expenseService.hasPendingExpensesInGroup(activeGroup.id, currentUser.id);
    if (hasPending) {
      Alert.alert(
        'Cannot Exit Group',
        'You have pending, settled or disputed bills that are not yet confirmed. Please settle and confirm all bills involving you before leaving.',
        [{ text: 'OK' }]
      );
      return;
    }

    // If creator is leaving and there are others, we need to pick a new admin
    const others = activeGroup.members.filter(m => m.id !== currentUser.id);
    if (activeGroup.createdBy === currentUser.id && others.length > 0) {
      setIsTransferAdminModalVisible(true);
      return;
    }

    // Simple exit for non-creators or last person
    Alert.alert('Exit Group', 'Are you sure you want to leave this group? You can still see your bill history in the exited groups section.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Exit Group',
        style: 'destructive',
        onPress: performExit
      }
    ]);
  };

  const performExit = async (newAdminId?: string) => {
    if (!currentUser || !activeGroup) return;
    try {
      setIsExitingGroup(true);
      await groupService.exitGroup(activeGroup.id, currentUser.id, newAdminId);
      setIsGroupInfoVisible(false);
      setActiveGroupId(null);
      setIsTransferAdminModalVisible(false);
      showToast('You have exited the group', 'info');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      showToast('Failed to exit group', 'error');
    } finally {
      setIsExitingGroup(false);
    }
  };

  const handleDeleteExitedGroup = (groupId: string, groupName: string) => {
    if (!currentUser) return;
    Alert.alert(
      'Delete Group History',
      `Are you sure you want to permanently delete your history for "${groupName}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await groupService.removeFromExitedMembers(groupId, currentUser.id);
              showToast('Group deleted permanently', 'success');
            } catch (e) {
              showToast('Failed to delete history', 'error');
            }
          }
        }
      ]
    );
  };

  const handleRemoveMember = async (memberId: string) => {
    const activeGroup = groups.find(g => g.id === activeGroupId);
    if (!activeGroup || !currentUser) return;

    if (activeGroup.createdBy !== currentUser.id) {
      showToast('Only the creator can remove members', 'error');
      return;
    }

    if (memberId === activeGroup.createdBy) {
      showToast('Creator cannot be removed', 'error');
      return;
    }

    Alert.alert('Remove Member', 'Are you sure you want to remove this member? This will move them to exited members.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await groupService.exitGroup(activeGroup.id, memberId);
            showToast('Member removed from active list', 'success');
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          } catch (e) {
            showToast('Failed to remove member', 'error');
          }
        }
      }
    ]);
  };

  const handleEditGroup = async () => {
    const activeGroup = groups.find(g => g.id === activeGroupId);
    if (!activeGroup || !editGroupName.trim()) return;

    try {
      setIsUpdatingGroup(true);
      await groupService.updateGroup(activeGroup.id, {
        name: editGroupName,
        description: editGroupDescription,
        canMembersInvite: canMembersInvite
      });
      setIsGroupInfoVisible(false);
      showToast('Group updated', 'success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      showToast('Failed to update group', 'error');
    } finally {
      setIsUpdatingGroup(false);
    }
  };

  const handleSendHelp = async () => {
    if (!helpContact.trim() || !helpMessage.trim()) {
      showToast('Please fill in both contact info and your message', 'error');
      return;
    }

    try {
      setIsSendingHelp(true);
      await helpService.sendMessage(helpContact, helpMessage, currentUser?.id);
      setIsSendingHelp(false);
      setIsHelpModalVisible(false);
      setHelpContact('');
      setHelpMessage('');
      showToast('Sent! Our support team will contact you soon.', 'success');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setIsSendingHelp(false);
      showToast('Failed to send message. Try again later.', 'error');
    }
  };

  if (isLoading && !isOnboardingVisible) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#000' : '#F8F9FA', justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color="#007AFF" />
      </SafeAreaView>
    );
  }

  // ONBOARDING
  if (isOnboardingVisible) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0A0F1F' : '#FFF' }]}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex1}>
          <ScrollView contentContainerStyle={styles.onboardingContainer} keyboardShouldPersistTaps="handled">
            {/* Circular Logo with glow ring */}
            <View style={[
              styles.onboardingIconContainer,
              {
                backgroundColor: isDark ? 'rgba(0,102,255,0.15)' : 'rgba(0,102,255,0.08)',
                width: 140, height: 140, borderRadius: 70,
                borderWidth: 3,
                borderColor: isDark ? 'rgba(0,102,255,0.35)' : 'rgba(0,102,255,0.18)',
              }
            ]}>
              <Image
                source={require('@/assets/images/logo.png')}
                style={{ width: 94, height: 94, borderRadius: 47 }}
                resizeMode="cover"
              />
            </View>
            <ThemedText style={[styles.onboardingTitle, { color: isDark ? '#FFF' : '#000', fontSize: 36, fontWeight: '900' }]}>
              {onboardingMode === 'signup' ? 'Split Smartly' : 'Welcome Back'}
            </ThemedText>
            <ThemedText style={[styles.onboardingSubtitle, { color: isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.5)', fontSize: 16, lineHeight: 24 }]}>
              {onboardingMode === 'signup'
                ? 'Manage expenses with friends effortlessly. No more awkward "who owes who" talks.'
                : 'Log in with your unique ID to see your expenses.'}
            </ThemedText>

            {onboardingMode === 'signup' && (
              <View style={styles.inputWrapper}>
                <ThemedText style={[styles.inputLabel, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)' }]}>DISPLAY NAME</ThemedText>
                <TextInput
                  style={[
                    styles.onboardingInput,
                    {
                      color: isDark ? '#FFF' : '#000',
                      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E0E0E5',
                      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F5F6FA',
                    }
                  ]}
                  placeholder="Your name"
                  placeholderTextColor={isDark ? 'rgba(255,255,255,0.25)' : '#ABABAB'}
                  value={tempUserName}
                  onChangeText={setTempUserName}
                  editable={!isLoading}
                />
              </View>
            )}

            {onboardingMode === 'signup' && (
              <View style={styles.inputWrapper}>
                <ThemedText style={[styles.inputLabel, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)' }]}>EMAIL (OPTIONAL)</ThemedText>
                <TextInput
                  style={[
                    styles.onboardingInput,
                    {
                      color: isDark ? '#FFF' : '#000',
                      borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E0E0E5',
                      backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F5F6FA',
                    }
                  ]}
                  placeholder="your@email.com"
                  placeholderTextColor={isDark ? 'rgba(255,255,255,0.25)' : '#ABABAB'}
                  value={tempEmail}
                  onChangeText={setTempEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!isLoading}
                />
              </View>
            )}

            <View style={styles.inputWrapper}>
              <View style={styles.labelRow}>
                <ThemedText style={[styles.inputLabel, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)' }]}>UNIQUE USER ID</ThemedText>
                {isCheckingId && <ActivityIndicator size="small" color="#007AFF" />}
              </View>
              <TextInput
                style={[
                  styles.onboardingInput,
                  {
                    color: isDark ? '#FFF' : '#000',
                    borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E0E0E5',
                    backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F5F6FA',
                  },
                  onboardingMode === 'signup' && isIdAvailable === true && { borderColor: '#4CD964', backgroundColor: isDark ? 'rgba(76,217,100,0.08)' : 'rgba(76,217,100,0.05)' },
                  onboardingMode === 'signup' && isIdAvailable === false && { borderColor: '#FF3B30', backgroundColor: isDark ? 'rgba(255,59,48,0.08)' : 'rgba(255,59,48,0.05)' }
                ]}
                placeholder="username"
                placeholderTextColor={isDark ? 'rgba(255,255,255,0.25)' : '#ABABAB'}
                value={tempUserId}
                onChangeText={(text) => setTempUserId(text.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                autoCapitalize="none"
                editable={!isLoading}
              />
            </View>

            <TouchableOpacity
              style={[
                styles.onboardingButton,
                ((onboardingMode === 'signup' ? (!isIdAvailable || !tempUserName) : !tempUserId) || isLoading) && { opacity: 0.5 }
              ]}
              onPress={handleOnboardingSubmit}
              disabled={(onboardingMode === 'signup' ? (!isIdAvailable || !tempUserName) : !tempUserId) || isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <ThemedText style={styles.onboardingButtonText}>
                  {onboardingMode === 'signup' ? 'Get Started' : 'Login'}
                </ThemedText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modeToggleBtn}
              onPress={() => {
                setOnboardingMode(onboardingMode === 'signup' ? 'login' : 'signup');
                setTempUserId('');
                setTempUserName('');
                setTempEmail('');
                setIsIdAvailable(null);
              }}
            >
              <ThemedText style={styles.modeToggleText}>
                {onboardingMode === 'signup' ? 'Already have an account? Login' : "New here? Sign Up"}
              </ThemedText>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.helpLink}
              onPress={() => setIsHelpModalVisible(true)}
            >
              <ThemedText style={styles.helpLinkText}>Having trouble? Contact Support</ThemedText>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>

        {/* HELP MODAL */}
        <Modal animationType="slide" transparent={true} visible={isHelpModalVisible}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF' }]}>
              <View style={styles.modalHeader}>
                <ThemedText style={styles.modalTitle}>Support Request</ThemedText>
                <TouchableOpacity onPress={() => setIsHelpModalVisible(false)}>
                  <IconSymbol name="plus" size={24} color={isDark ? '#555' : '#AAA'} style={{ transform: [{ rotate: '45deg' }] }} />
                </TouchableOpacity>
              </View>

              <ThemedText style={{ opacity: 0.6, marginBottom: 20 }}>
                Describe your issue below. Our admin will look into it.
              </ThemedText>

              <View style={styles.inputWrapper}>
                <ThemedText style={styles.inputLabel}>EMAIL OR USER ID</ThemedText>
                <TextInput
                  style={[styles.onboardingInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#3A3A3C' : '#E5E5E7' }]}
                  placeholder="How can we reach you?"
                  placeholderTextColor={isDark ? '#555' : '#AAA'}
                  value={helpContact}
                  onChangeText={setHelpContact}
                />
              </View>

              <View style={[styles.inputWrapper, { marginTop: 15 }]}>
                <ThemedText style={styles.inputLabel}>MESSAGE</ThemedText>
                <TextInput
                  style={[styles.onboardingInput, {
                    color: isDark ? '#fff' : '#000',
                    borderColor: isDark ? '#3A3A3C' : '#E5E5E7',
                    height: 100,
                    textAlignVertical: 'top',
                    paddingTop: 12
                  }]}
                  placeholder="Explain your problem..."
                  placeholderTextColor={isDark ? '#555' : '#AAA'}
                  value={helpMessage}
                  onChangeText={setHelpMessage}
                  multiline
                />
              </View>

              <TouchableOpacity
                style={[styles.onboardingButton, { marginTop: 25 }, isSendingHelp && { opacity: 0.5 }]}
                onPress={handleSendHelp}
                disabled={isSendingHelp}
              >
                {isSendingHelp ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <ThemedText style={styles.onboardingButtonText}>Send Message</ThemedText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // GROUP LIST
  if (!activeGroupId) {
    const filters: ('All' | 'Recent' | 'Owe' | 'Owed')[] = ['All', 'Recent', 'Owe', 'Owed'];

    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0A0F1F' : '#FFF' }]}>
        <View style={styles.listContainer}>
          <View style={[styles.brandContainer, { backgroundColor: isDark ? '#0A0F1F' : '#F0F2F5' }]}>
            <View style={styles.brandIconWrapper}>
              <Image
                source={require('@/assets/images/logo.png')}
                style={{ width: 52, height: 52, borderRadius: 14 }}
                resizeMode="contain"
              />
              <View style={styles.logoTextContainer}>
                <ThemedText style={[styles.logoName, { color: isDark ? '#FFF' : '#0A0F1F', fontSize: 24, fontWeight: '900' }]}>SplitBill</ThemedText>
                <ThemedText style={[styles.logoSubtitle, { color: isDark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.5)', fontSize: 10, letterSpacing: 1.2 }]}>SMART EXPENSE TRACKER</ThemedText>
              </View>
            </View>
          </View>

          <View style={[
            styles.mainSearchBar,
            {
              backgroundColor: Colors[isDark ? 'dark' : 'light'].surface,
              borderColor: Colors[isDark ? 'dark' : 'light'].border,
              marginBottom: 20
            }
          ]}>
            <IconSymbol name="magnifyingglass" size={20} color={Colors[isDark ? 'dark' : 'light'].icon} />
            <TextInput
              style={[styles.searchInput, { color: Colors[isDark ? 'dark' : 'light'].text }]}
              placeholder="Search groups or friends..."
              placeholderTextColor={Colors[isDark ? 'dark' : 'light'].icon}
              value={groupSearchTerm}
              onChangeText={setGroupSearchTerm}
            />
          </View>

          <View style={{ marginBottom: 25 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {filters.map((filter) => (
                <TouchableOpacity
                  key={filter}
                  onPress={() => {
                    setActiveFilter(filter);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: activeFilter === filter ? Colors[isDark ? 'dark' : 'light'].primary : Colors[isDark ? 'dark' : 'light'].surface,
                      borderColor: activeFilter === filter ? Colors[isDark ? 'dark' : 'light'].primary : Colors[isDark ? 'dark' : 'light'].border
                    }
                  ]}
                >
                  <ThemedText style={[
                    styles.filterChipText,
                    { color: activeFilter === filter ? '#FFF' : Colors[isDark ? 'dark' : 'light'].textSecondary }
                  ]}>
                    {filter}
                  </ThemedText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listScrollContent}>
            {filteredGroups.length > 0 && (
              <View style={styles.sectionHeader}>
                <ThemedText style={styles.sectionTitle}>Active Groups ({filteredGroups.length})</ThemedText>
              </View>
            )}
            {filteredGroups.map((group) => {
              const balance = groupBalances[group.id] || { toReceive: 0, toPay: 0 };
              const hasOwe = balance.toPay > 0;
              const hasGet = balance.toReceive > 0;

              return (
                <TouchableOpacity
                  key={group.id}
                  onPress={() => {
                    setActiveGroupId(group.id);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  }}
                  activeOpacity={0.8}
                  style={[
                    styles.newGroupCard,
                    {
                      backgroundColor: Colors[isDark ? 'dark' : 'light'].surface,
                      borderColor: Colors[isDark ? 'dark' : 'light'].border
                    }
                  ]}
                >
                  <View style={styles.groupCardContent}>
                    <View style={[styles.newGroupIcon, { backgroundColor: group.groupIconUrl ? 'transparent' : (isDark ? '#2C2C2E' : '#F2F2F7') }]}>
                      {group.groupIconUrl ? (
                        <Image source={{ uri: group.groupIconUrl }} style={styles.groupIconImage} />
                      ) : (
                        <ThemedText style={[styles.groupInitial, { color: Colors[isDark ? 'dark' : 'light'].primary }]}>{group.name.charAt(0)}</ThemedText>
                      )}
                    </View>
                    <View style={{ flex: 1, marginLeft: 15 }}>
                      <ThemedText style={[styles.newGroupCardName, { color: isDark ? '#FFF' : '#000' }]}>{group.name}</ThemedText>
                      <ThemedText style={[styles.newGroupCardSubtitle, { color: isDark ? '#8E8E93' : '#636366' }]}>{group.members?.length || 0} Members</ThemedText>
                      <ThemedText style={[styles.lastExpenseText, { color: isDark ? '#636366' : '#8E8E93' }]}>Last expense: {getLastExpenseText(group.id)}</ThemedText>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      {notifications.filter(n => n.groupId === group.id && (n.status === 'PENDING' || n.status === 'UNREAD')).length > 0 && (
                        <View style={styles.notificationBadgeDot} />
                      )}
                      <IconSymbol name="chevron.right" size={16} color={Colors[isDark ? 'dark' : 'light'].icon} />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}

            {filteredGroups.length === 0 && filteredExitedGroups.length === 0 && (
              <View style={styles.emptyState}>
                <IconSymbol name="person.3.fill" size={60} color="#007AFF05" />
                <ThemedText style={styles.emptyText}>
                  {groupSearchTerm ? 'No groups found' : 'Create a group to start splitting bills'}
                </ThemedText>
              </View>
            )}

            {filteredExitedGroups.length > 0 && (
              <>
                <View style={[styles.sectionHeader, { marginTop: 40 }]}>
                  <ThemedText style={styles.sectionTitle}>Exited Groups ({filteredExitedGroups.length})</ThemedText>
                </View>
                {filteredExitedGroups.map((group) => (
                  <TouchableOpacity
                    key={group.id}
                    onPress={() => {
                      setActiveGroupId(group.id);
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    }}
                    onLongPress={() => handleDeleteExitedGroup(group.id, group.name)}
                    activeOpacity={0.7}
                    style={[styles.newGroupCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF', opacity: 0.6 }]}
                  >
                    <View style={styles.groupCardContent}>
                      <View style={[styles.newGroupIcon, { backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}>
                        {group.groupIconUrl ? (
                          <Image source={{ uri: group.groupIconUrl }} style={styles.groupIconImage} />
                        ) : (
                          <ThemedText style={[styles.groupInitial, { color: '#8E8E93' }]}>{group.name.charAt(0)}</ThemedText>
                        )}
                      </View>
                      <View style={{ flex: 1, marginLeft: 15 }}>
                        <ThemedText style={[styles.newGroupCardName, { color: isDark ? '#FFF' : '#000', opacity: 0.5 }]}>{group.name}</ThemedText>
                        <ThemedText style={[styles.newGroupCardSubtitle, { color: '#8E8E93' }]}>Exited • History available</ThemedText>
                        <ThemedText style={[styles.lastExpenseText, { color: '#636366' }]}>Last expense: {getLastExpenseText(group.id)}</ThemedText>
                      </View>
                      <IconSymbol name="lock.fill" size={16} color={isDark ? '#3A3A3C' : '#C7C7CC'} />
                    </View>
                  </TouchableOpacity>
                ))}
              </>
            )}
          </ScrollView>

          <TouchableOpacity
            style={styles.fab}
            onPress={() => setIsModalVisible(true)}
          >
            <IconSymbol name="plus" size={32} color="#FFF" />
          </TouchableOpacity>
        </View>

        {/* NEW GROUP MODAL */}
        <Modal animationType="slide" transparent={true} visible={isModalVisible}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF' }]}>
              <ThemedText style={styles.modalTitle}>New Group</ThemedText>
              <View style={{ alignItems: 'center', marginBottom: 25 }}>
                <TouchableOpacity onPress={handlePickGroupIcon} disabled={isUploadingGroupIcon}>
                  <View style={[styles.groupIcon, { width: 80, height: 80, borderRadius: 30, backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}>
                    {isUploadingGroupIcon ? (
                      <ActivityIndicator color="#007AFF" />
                    ) : newGroupIconUrl ? (
                      <Image source={{ uri: newGroupIconUrl }} style={{ width: 80, height: 80, borderRadius: 30 }} />
                    ) : (
                      <IconSymbol name="camera.fill" size={32} color={isDark ? '#555' : '#AAA'} />
                    )}
                  </View>
                  <View style={styles.editBadgeSmall}>
                    <IconSymbol name="plus" size={14} color="#FFF" />
                  </View>
                </TouchableOpacity>
                <ThemedText style={styles.modalLabel}>GROUP ICON</ThemedText>
              </View>

              <TextInput
                style={[styles.modalInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#3A3A3C' : '#E5E5E7' }]}
                placeholder="Enter group name"
                placeholderTextColor={isDark ? '#555' : '#AAA'}
                value={newGroupName}
                onChangeText={setNewGroupName}
              />
              <TextInput
                style={[styles.modalInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#3A3A3C' : '#E5E5E7', height: 100, textAlignVertical: 'top', paddingTop: 15 }]}
                placeholder="Description (Optional)"
                placeholderTextColor={isDark ? '#555' : '#AAA'}
                value={newGroupDescription}
                onChangeText={setNewGroupDescription}
                multiline
              />
              <View style={styles.modalButtons}>
                <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={() => {
                  setIsModalVisible(false);
                  setNewGroupIconUrl(null);
                }}>
                  <ThemedText style={styles.cancelButtonText}>Cancel</ThemedText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalButton, styles.createButton, isCreatingGroup && { opacity: 0.7 }]}
                  onPress={addNewGroup}
                  disabled={isCreatingGroup}
                >
                  {isCreatingGroup ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <ThemedText style={styles.createButtonText}>Create</ThemedText>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // GROUP DASHBOARD (ACTIVE or EXITED)
  const activeGroup = groups.find(g => g.id === activeGroupId) || exitedGroups.find(g => g.id === activeGroupId);
  if (!activeGroup || !currentUser) return null;

  const isExited = exitedGroups.some(g => g.id === activeGroupId);

  const { toReceive, toPay } = expenseService.getSummaryForUser(expenses, currentUser.id);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: isDark ? '#0A0F1F' : '#FFF' }]}>
      {/* Fix #2: KeyboardAvoidingView so inputs don't hide behind keyboard in APK builds */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'android' ? 0 : 0}
      >
        <View style={[styles.activeHeader, { backgroundColor: isDark ? '#0A0F1F' : '#F0F2F5', borderBottomLeftRadius: 24, borderBottomRightRadius: 24 }]}>
          <TouchableOpacity
            onPress={() => setActiveGroupId(null)}
            style={[styles.backBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)' }]}
          >
            <IconSymbol name="chevron.left" size={20} color={isDark ? '#fff' : '#000'} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setEditGroupName(activeGroup.name);
              setEditGroupDescription(activeGroup.description || '');
              setCanMembersInvite(activeGroup.canMembersInvite || false);
              setIsGroupInfoVisible(true);
            }}
            style={{ flex: 1, marginLeft: 15 }}
          >
            <View>
              <ThemedText style={[styles.groupNameText, { color: isDark ? '#FFF' : '#0A0F1F' }]}>{activeGroup.name}</ThemedText>
              <ThemedText style={[styles.groupMetaText, { color: isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.5)' }]}>{activeGroup.members?.length} Members • Tap for info</ThemedText>
            </View>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row' }}>
            {!isExited && (
              <>
                {(activeGroup.createdBy === currentUser?.id || activeGroup.canMembersInvite) && (
                  <TouchableOpacity onPress={() => setIsInviteSearchVisible(true)} style={styles.shareBtn}>
                    <IconSymbol name="person.badge.plus.fill" size={24} color="#007AFF" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={shareInvite} style={styles.shareBtn}>
                  <IconSymbol name="link" size={22} color="#007AFF" />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.activeScrollContent} showsVerticalScrollIndicator={false}>
          {isExited && (
            <View style={[styles.statusBadge, { alignSelf: 'center', backgroundColor: '#8E8E9320', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, marginBottom: 20 }]}>
              <ThemedText style={{ color: '#8E8E93', fontWeight: '700', fontSize: 13 }}>READ ONLY HISTORY</ThemedText>
            </View>
          )}
          {/* Balance Cards */}
          <View style={styles.balanceRow}>
            <View style={[styles.balanceCard, { backgroundColor: '#1B5E20' }]}>
              <ThemedText style={[styles.balanceLabel, { color: '#FFF' }]}>To Receive</ThemedText>
              <ThemedText style={[styles.balanceValue, { color: '#FFF' }]}>₹{toReceive.toFixed(0)}</ThemedText>
            </View>
            <View style={[styles.balanceCard, { backgroundColor: '#B71C1C' }]}>
              <ThemedText style={[styles.balanceLabel, { color: '#FFF' }]}>To Pay</ThemedText>
              <ThemedText style={[styles.balanceValue, { color: '#FFF' }]}>₹{toPay.toFixed(0)}</ThemedText>
            </View>
          </View>

          {/* Add Entry Button */}
          {!isExited && (
            <TouchableOpacity
              style={styles.addEntryBtn}
              onPress={() => setIsExpenseModalVisible(true)}
            >
              <IconSymbol name="plus.circle.fill" size={24} color="#FFF" />
              <ThemedText style={styles.addEntryText}>Add New Bill</ThemedText>
            </TouchableOpacity>
          )}

          <View style={styles.sectionHeader}>
            <ThemedText style={styles.sectionTitle}>Net Balances</ThemedText>
          </View>

          {(() => {
            const balances = expenseService.getMemberBalances(expenses, currentUser.id);
            const balanceItems = Object.entries(balances).filter(([id, data]) => Math.abs(data.amount) > 0.1);

            if (balanceItems.length === 0) {
              return (
                <View style={[styles.expenseItem, { backgroundColor: 'transparent', justifyContent: 'center', height: 60 }]}>
                  <ThemedText style={{ opacity: 0.4, fontSize: 13 }}>Everything is settled! ✌️</ThemedText>
                </View>
              );
            }

            return balanceItems.map(([id, data]) => (
              <View key={id} style={[styles.expenseItem, { backgroundColor: isDark ? '#1C1C1E' : '#FFF', marginBottom: 12 }]}>
                <UserAvatar userId={id} name={data.name} size={44} radius={14} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <ThemedText style={styles.expenseSubject}>{data.name}</ThemedText>
                  <ThemedText style={[styles.expenseInfo, { color: data.amount > 0 ? '#4CD964' : '#FF3B30' }]}>
                    {data.amount > 0 ? 'owes you' : 'you owe'}
                  </ThemedText>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <ThemedText style={[styles.expenseAmount, { color: data.amount > 0 ? '#4CD964' : '#FF3B30', fontSize: 16 }]}>
                    ₹{Math.abs(data.amount).toFixed(0)}
                  </ThemedText>
                  {data.amount < 0 && (
                    <TouchableOpacity
                      onPress={() => handleMemberPay(id, data.name, data.amount)}
                      disabled={!!payingMemberId}
                      style={{
                        marginTop: 4,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        backgroundColor: payingMemberId === id ? '#005FCC' : '#007AFF',
                        borderRadius: 8,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        minWidth: 74,
                        justifyContent: 'center',
                        opacity: payingMemberId && payingMemberId !== id ? 0.5 : 1,
                      }}
                    >
                      {payingMemberId === id ? (
                        <ActivityIndicator size="small" color="#FFF" style={{ transform: [{ scale: 0.75 }] }} />
                      ) : null}
                      <ThemedText style={{ color: '#FFF', fontSize: 11, fontWeight: '700' }}>
                        {payingMemberId === id ? 'Opening...' : 'PAY NOW'}
                      </ThemedText>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ));
          })()}

          {/* ── TRANSACTIONS ── */}
          <View style={[styles.sectionHeader, { marginTop: 24 }]}>
            <ThemedText style={styles.sectionTitle}>Transactions</ThemedText>
            <TouchableOpacity
              onPress={() => setGroupFilterMode(m => m === 'all' ? 'smart' : 'all')}
              style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: groupFilterMode === 'all' ? '#007AFF' : (isDark ? '#2C2C2E' : '#F2F2F7'), borderRadius: 10 }}
            >
              <ThemedText style={{ fontSize: 12, fontWeight: '700', color: groupFilterMode === 'all' ? '#FFF' : (isDark ? '#AAA' : '#555') }}>
                {groupFilterMode === 'all' ? 'All Time' : 'This Month'}
              </ThemedText>
            </TouchableOpacity>
          </View>

          {/* Month picker row */}
          {groupFilterMode === 'smart' && (
            <View style={{ marginBottom: 16 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
                {MONTHS.map((m, idx) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => { setGroupFilterMonth(idx); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
                    style={[{
                      paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12,
                      backgroundColor: groupFilterMonth === idx ? '#007AFF' : (isDark ? '#2C2C2E' : '#F2F2F7')
                    }]}
                  >
                    <ThemedText style={{ fontSize: 13, fontWeight: '700', color: groupFilterMonth === idx ? '#FFF' : (isDark ? '#AAA' : '#555') }}>{m}</ThemedText>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {(() => {
            // Apply date filter
            const visibleExpenses = groupFilterMode === 'all'
              ? expenses
              : expenses.filter(e => {
                const d = e.createdAt?.toDate();
                return d && d.getMonth() === groupFilterMonth && d.getFullYear() === groupFilterYear;
              });

            // Group by subject + paidBy + 5-min bucket to merge "Split All" rows into 1 card.
            // serverTimestamp() gives each row a slightly different second, so we bucket
            // to a 5-minute window (seconds / 300) so same-transaction rows always merge.
            const billGroups: Record<string, { key: string; subject: string; paidById: string; paidByName: string; totalAmount: number; originalTotal: number; myShareAmount: number; rows: ExpenseSchema[] }> = {};
            visibleExpenses.forEach(exp => {
              // Strip split-specific suffixes to get the base subject for grouping
              const baseSubject = exp.subject
                .split('(')[0]             // remove "(X%)" or "(Split All)"
                .replace('Split All', '')
                .replace('Lent for:', '')
                .replace('My share:', '')
                .trim() || exp.subject;

              // Round to nearest 5-minute window so rows added within the same action merge
              const timeBucket = Math.floor((exp.createdAt?.seconds || 0) / 300);
              const key = `${exp.paidById}__${baseSubject}__${timeBucket}`;

              if (!billGroups[key]) {
                billGroups[key] = {
                  key,
                  subject: baseSubject,
                  paidById: exp.paidById,
                  paidByName: exp.paidByName,
                  totalAmount: 0,
                  originalTotal: 0,
                  myShareAmount: 0,
                  rows: []
                };
              }
              billGroups[key].totalAmount += parseFloat(exp.amount);
              billGroups[key].rows.push(exp);
            });

            // Calculate original full bill amount and personal share
            Object.values(billGroups).forEach(bg => {
              let originalTotal = bg.totalAmount; // fallback to sum for manual/FULL

              if (bg.rows.length > 0) {
                const sample = bg.rows[0];
                if (sample.subject.includes('(Split All)')) {
                  // original = individual share * (all other people + payer)
                  originalTotal = parseFloat(sample.amount) * (bg.rows.length + 1);
                } else {
                  const match = sample.subject.match(/\((\d+(\.\d+)?)%\)/);
                  if (match && match[1]) {
                    const pct = parseFloat(match[1]);
                    if (pct > 0) {
                      originalTotal = parseFloat(sample.amount) / (pct / 100);
                    }
                  }
                }
              }
              bg.originalTotal = originalTotal;

              // If I didn't pay this bill, my obligation is ONLY my specific row(s)
              bg.myShareAmount = bg.rows
                .filter(r => r.owedById === currentUser!.id)
                .reduce((sum, r) => sum + parseFloat(r.amount), 0);
            });

            const sortedGroups = Object.values(billGroups).sort((a, b) => {
              const tA = a.rows[0]?.createdAt?.toMillis() || 0;
              const tB = b.rows[0]?.createdAt?.toMillis() || 0;
              return tB - tA;
            });

            // Group by date
            const byDate: Record<string, typeof sortedGroups> = {};
            sortedGroups.forEach(bg => {
              const d = bg.rows[0]?.createdAt?.toDate();
              if (!d) return;
              const label = d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
              if (!byDate[label]) byDate[label] = [];
              byDate[label].push(bg);
            });

            if (sortedGroups.length === 0) {
              return (
                <View style={styles.noTransactions}>
                  <ThemedText style={{ opacity: 0.3 }}>No transactions {groupFilterMode === 'smart' ? 'this month' : 'yet'}.</ThemedText>
                </View>
              );
            }

            return Object.entries(byDate).map(([dateTitle, dayGroups]) => (
              <View key={dateTitle}>
                <View style={styles.dateLabelContainer}>
                  <ThemedText style={styles.dateLabel}>{dateTitle}</ThemedText>
                </View>
                {dayGroups.map((bg) => {
                  const isExpanded = expandedExpenseKey === bg.key;
                  const iMultiPerson = bg.rows.length > 1;
                  const isMyBill = bg.paidById === currentUser!.id;
                  const allConfirmed = bg.rows.every(r => r.status === 'CONFIRMED');
                  const someSettled = bg.rows.some(r => r.status === 'SETTLED');
                  const someDisputed = bg.rows.some(r => r.status === 'DISPUTED');
                  const cardStatus = allConfirmed ? 'CONFIRMED' : someDisputed ? 'DISPUTED' : someSettled ? 'SETTLED' : 'PENDING';
                  const statusColor = cardStatus === 'CONFIRMED' ? '#4CD964' : cardStatus === 'DISPUTED' ? '#FF3B30' : '#FF9500';

                  return (
                    <TouchableOpacity
                      key={bg.key}
                      style={[styles.expenseItem, { backgroundColor: isDark ? '#1C1C1E' : '#F6F8FA', borderColor: isDark ? '#2C2C2E' : '#EAEEF2', flexDirection: 'column', alignItems: 'stretch', padding: 0, overflow: 'hidden' }]}
                      onPress={() => setExpandedExpenseKey(isExpanded ? null : bg.key)}
                      onLongPress={() => bg.rows.length === 1 && deleteExpense(bg.rows[0].id)}
                      activeOpacity={0.85}
                    >
                      {/* Card Header Row */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16 }}>
                        <View style={[styles.expenseIcon, { backgroundColor: isMyBill ? '#4CD96415' : '#FF3B3015' }]}>
                          <IconSymbol
                            name={isMyBill ? 'dollarsign.circle.fill' : 'clock.fill'}
                            size={20}
                            color={isMyBill ? '#4CD964' : '#FF3B30'}
                          />
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <ThemedText style={styles.expenseSubject}>{bg.subject}</ThemedText>
                          <ThemedText style={[styles.expenseInfo, { color: isDark ? '#A1A1A6' : '#636366' }]}>
                            {isMyBill ? 'You paid' : `${bg.paidByName} paid`} ₹{bg.originalTotal.toFixed(0)}
                            {iMultiPerson ? ` • ${bg.rows.length + 1} people` : ''}
                          </ThemedText>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <ThemedText style={{ fontSize: 9, fontWeight: '800', color: isDark ? '#AAA' : '#48484A', marginBottom: 2 }}>
                            {isMyBill ? 'LENT' : 'YOU OWE'}
                          </ThemedText>
                          <ThemedText style={[styles.expenseAmount, { color: isMyBill ? '#4CD964' : (bg.myShareAmount > 0 ? '#FF3B30' : '#888'), fontSize: 17 }]}>
                            {isMyBill ? '+' : (bg.myShareAmount > 0 ? '-' : '')} ₹{isMyBill ? bg.totalAmount.toFixed(0) : bg.myShareAmount.toFixed(0)}
                          </ThemedText>
                          <View style={[styles.statusBadge, { backgroundColor: statusColor + '20', marginTop: 4 }]}>
                            <ThemedText style={[styles.statusText, { color: statusColor }]}>{cardStatus}</ThemedText>
                          </View>
                        </View>
                        {iMultiPerson && (
                          <IconSymbol
                            name={isExpanded ? 'chevron.up' : 'chevron.down'}
                            size={14}
                            color={isDark ? '#555' : '#BBB'}
                            style={{ marginLeft: 10 }}
                          />
                        )}
                      </View>

                      {/* Expanded Detail Rows */}
                      <AnimatedExpandable expanded={isExpanded} duration={350}>
                        <View style={{ borderTopWidth: 1, borderTopColor: isDark ? '#2C2C2E' : '#EAEEF2', paddingHorizontal: 16, paddingBottom: 14 }}>
                          {bg.rows.map((row, ri) => (
                            <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: ri < bg.rows.length - 1 ? 0.5 : 0, borderBottomColor: isDark ? '#2C2C2E' : '#EAEEF2' }}>
                              <UserAvatar userId={row.owedById} name={row.owedByName} size={34} radius={11} />
                              <View style={{ flex: 1, marginLeft: 10 }}>
                                <ThemedText style={{ fontWeight: '700', fontSize: 14 }}>{row.owedByName}</ThemedText>
                                <ThemedText style={{ fontSize: 11, color: isDark ? '#A1A1A6' : '#636366' }}>
                                  {row.owedById === currentUser!.id ? 'You owe this' : 'Owes you'}
                                </ThemedText>
                              </View>
                              <View style={{ alignItems: 'flex-end' }}>
                                <ThemedText style={{ fontWeight: '800', fontSize: 15, color: row.owedById === currentUser!.id ? '#FF3B30' : '#4CD964' }}>₹{parseFloat(row.amount).toFixed(0)}</ThemedText>
                                <View style={[styles.statusBadge, { backgroundColor: (row.status === 'CONFIRMED' ? '#4CD964' : row.status === 'DISPUTED' ? '#FF3B30' : '#FF9500') + '20', marginTop: 2 }]}>
                                  <ThemedText style={[styles.statusText, { color: row.status === 'CONFIRMED' ? '#4CD964' : row.status === 'DISPUTED' ? '#FF3B30' : '#FF9500' }]}>{row.status}</ThemedText>
                                </View>
                              </View>
                              {row.status === 'DISPUTED' && row.paidById === currentUser!.id && (
                                <TouchableOpacity
                                  onPress={() => startEditExpense(row)}
                                  style={{ marginLeft: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: Colors[isDark ? 'dark' : 'light'].primary, borderRadius: 8 }}
                                >
                                  <ThemedText style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}>EDIT</ThemedText>
                                </TouchableOpacity>
                              )}
                            </View>
                          ))}
                        </View>
                      </AnimatedExpandable>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ));
          })()}

        </ScrollView>

        {/* ADD EXPENSE MODAL */}
        < Modal animationType="slide" transparent={true} visible={isExpenseModalVisible} >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKeyView}>
              <View style={[styles.expenseModal, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF' }]}>
                <View style={styles.modalHeader}>
                  <ThemedText style={styles.modalTitle}>Add Transaction</ThemedText>
                  <TouchableOpacity onPress={() => { setEditingBillId(null); setIsExpenseModalVisible(false); }}>
                    <IconSymbol name="plus" size={24} color={isDark ? '#555' : '#AAA'} style={{ transform: [{ rotate: '45deg' }] }} />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  {billItems.map((item, index) => {
                    const totalPct = Object.values(item.splits).reduce((sum, val) => sum + (parseFloat(val) || 0), 0);
                    const remainingPct = Math.max(0, 100 - totalPct);

                    return (
                      <View key={item.id} style={[styles.billItemContainer, { borderBottomColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}>
                        <View style={styles.itemHeader}>
                          <ThemedText style={styles.itemIndex}>ITEM #{index + 1}</ThemedText>
                          {billItems.length > 1 && (
                            <TouchableOpacity onPress={() => removeItem(item.id)}>
                              <IconSymbol name="plus" size={20} color="#FF3B30" style={{ transform: [{ rotate: '45deg' }] }} />
                            </TouchableOpacity>
                          )}
                        </View>

                        <View style={[styles.amountInputRow, { borderBottomColor: isDark ? '#3A3A3C' : '#E5E5E7' }]}>
                          <ThemedText style={styles.currencySymbol}>₹</ThemedText>
                          <TextInput
                            style={[styles.largeInput, { color: isDark ? '#fff' : '#000' }]}
                            placeholder="0"
                            placeholderTextColor={isDark ? '#333' : '#CCC'}
                            keyboardType="numeric"
                            value={item.amount}
                            onChangeText={(val) => updateItem(item.id, { amount: val })}
                          />
                        </View>

                        <TextInput
                          style={[styles.subjectInput, { color: isDark ? '#fff' : '#000', backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}
                          placeholder="What is this for?"
                          placeholderTextColor={isDark ? '#555' : '#AAA'}
                          value={item.subject}
                          onChangeText={(val) => updateItem(item.id, { subject: val })}
                        />

                        <View style={[styles.splitToggleContainer, { backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}>
                          <TouchableOpacity
                            style={[styles.toggleOption, item.splitType === 'SELECTED' && [styles.toggleActive, { backgroundColor: isDark ? '#3A3A3C' : '#FFF' }]]}
                            onPress={() => updateItem(item.id, { splitType: 'SELECTED', singleOwerId: undefined })}
                          >
                            <ThemedText style={[styles.toggleText, item.splitType === 'SELECTED' && styles.toggleTextActive]}>Single Person</ThemedText>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.toggleOption, item.splitType === 'SPLIT' && [styles.toggleActive, { backgroundColor: isDark ? '#3A3A3C' : '#FFF' }]]}
                            onPress={() => updateItem(item.id, { splitType: 'SPLIT' })}
                          >
                            <ThemedText style={[styles.toggleText, item.splitType === 'SPLIT' && styles.toggleTextActive]}>Split %</ThemedText>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.toggleOption, item.splitType === 'EQUAL' && [styles.toggleActive, { backgroundColor: isDark ? '#3A3A3C' : '#FFF' }]]}
                            onPress={() => updateItem(item.id, { splitType: 'EQUAL', selectedOwerIds: activeGroup.members.filter(m => m.id !== currentUser.id).map(m => m.id), includeMe: true })}
                          >
                            <ThemedText style={[styles.toggleText, item.splitType === 'EQUAL' && styles.toggleTextActive]}>Split Equal</ThemedText>
                          </TouchableOpacity>
                        </View>

                        <View style={styles.membersArea}>
                          {item.splitType === 'SPLIT' && (
                            <View style={styles.splitHeader}>
                              <ThemedText style={styles.remainingText}>
                                {remainingPct > 0 ? `${remainingPct}% remaining` : 'Total 100% reached'}
                              </ThemedText>
                            </View>
                          )}

                          {/* Include Me toggle — only for EQUAL split */}
                          {item.splitType === 'EQUAL' && (
                            <TouchableOpacity
                              onPress={() => updateItem(item.id, { includeMe: !item.includeMe })}
                              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0.5, borderColor: isDark ? '#2C2C2E' : '#F2F2F7', marginBottom: 4 }}
                            >
                              <AnimatedCheckbox
                                checked={!!item.includeMe}
                                onPress={() => updateItem(item.id, { includeMe: !item.includeMe })}
                                color="#0066FF"
                                size={28}
                              />
                              <View style={{ flex: 1, marginLeft: 12 }}>
                                <ThemedText style={{ fontWeight: '700', fontSize: 15 }}>Include Me in Split</ThemedText>
                                <ThemedText style={{ fontSize: 12, color: isDark ? '#A1A1A6' : '#636366' }}>
                                  {item.includeMe
                                    ? `Your share: ₹${(parseFloat(item.amount || '0') / (item.selectedOwerIds.length + 1)).toFixed(0)}`
                                    : 'You bear no share — full amount split among others'}
                                </ThemedText>
                              </View>
                            </TouchableOpacity>
                          )}

                          {activeGroup.members.filter(m => m.id !== currentUser.id).map((member) => (
                            <View key={member.id} style={styles.memberRow}>
                              <TouchableOpacity
                                style={styles.memberInfo}
                                onPress={() => {
                                  if (item.splitType === 'SELECTED') {
                                    updateItem(item.id, { singleOwerId: member.id });
                                  } else if (item.splitType === 'EQUAL') {
                                    const current = item.selectedOwerIds;
                                    const isSelected = current.includes(member.id);
                                    updateItem(item.id, {
                                      selectedOwerIds: isSelected ? current.filter(id => id !== member.id) : [...current, member.id]
                                    });
                                  }
                                }}
                              >
                                <UserAvatar userId={member.id} name={member.name} size={36} radius={12} />
                                <View style={{ flex: 1, marginLeft: 14 }}>
                                  <ThemedText style={styles.memberName}>{member.name}</ThemedText>
                                  {item.splitType === 'EQUAL' && item.selectedOwerIds.includes(member.id) && (
                                    <ThemedText style={{ fontSize: 12, color: '#007AFF', fontWeight: '600' }}>
                                      ₹{(parseFloat(item.amount || '0') / Math.max(item.includeMe ? item.selectedOwerIds.length + 1 : item.selectedOwerIds.length, 1)).toFixed(0)} each
                                    </ThemedText>
                                  )}
                                </View>
                              </TouchableOpacity>

                              {/* SELECTED: animated radio — only one can be chosen */}
                              {item.splitType === 'SELECTED' && (
                                <AnimatedRadio
                                  selected={item.singleOwerId === member.id}
                                  onPress={() => updateItem(item.id, { singleOwerId: member.id })}
                                  color="#0066FF"
                                  size={26}
                                />
                              )}

                              {/* EQUAL: animated checkbox — multiple can be chosen */}
                              {item.splitType === 'EQUAL' && (
                                <AnimatedCheckbox
                                  checked={item.selectedOwerIds.includes(member.id)}
                                  onPress={() => {
                                    const current = item.selectedOwerIds;
                                    const isSelected = current.includes(member.id);
                                    updateItem(item.id, {
                                      selectedOwerIds: isSelected ? current.filter(id => id !== member.id) : [...current, member.id]
                                    });
                                    Haptics.selectionAsync();
                                  }}
                                  color="#0066FF"
                                  size={26}
                                  square={true}
                                />
                              )}

                              {item.splitType === 'SPLIT' && (
                                <View style={[styles.percentageInputWrapper, { backgroundColor: isDark ? '#3A3A3C' : '#F2F2F7' }]}>
                                  <TextInput
                                    style={[styles.percentageInput, { color: isDark ? '#fff' : '#000' }]}
                                    placeholder="0"
                                    placeholderTextColor={isDark ? '#555' : '#AAA'}
                                    keyboardType="numeric"
                                    value={item.splits[member.id] || ''}
                                    onChangeText={(val) => updateSplit(item.id, member.id, val)}
                                  />
                                  <ThemedText style={styles.pctSign}>%</ThemedText>
                                </View>
                              )}
                            </View>
                          ))}
                        </View>
                      </View>
                    );
                  })}

                  <TouchableOpacity style={styles.addItemBtn} onPress={addAnotherItem}>
                    <IconSymbol name="plus" size={20} color="#007AFF" />
                    <ThemedText style={styles.addItemText}>Add Another Item</ThemedText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.submitExpenseBtn, { marginTop: 20 }]}
                    onPress={handleAddExpense}
                    disabled={isSubmittingExpense}
                  >
                    {isSubmittingExpense ? (
                      <ActivityIndicator color="#FFF" />
                    ) : (
                      <ThemedText style={styles.submitExpenseText}>{editingBillId ? 'Update Bill' : 'Create Bill'}</ThemedText>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal >

        {/* INVITE SEARCH MODAL */}
        < Modal animationType="slide" transparent={true} visible={isInviteSearchVisible} >
          <View style={styles.modalOverlay}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalKeyView}>
              <View style={[styles.expenseModal, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF', height: height * 0.7 }]}>
                <View style={styles.modalHeader}>
                  <ThemedText style={styles.modalTitle}>Invite Member</ThemedText>
                  <TouchableOpacity onPress={() => setIsInviteSearchVisible(false)}>
                    <IconSymbol name="xmark" size={24} color={isDark ? '#555' : '#AAA'} />
                  </TouchableOpacity>
                </View>

                <View style={[styles.searchBar, { backgroundColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}>
                  <IconSymbol name="magnifyingglass" size={18} color={isDark ? '#555' : '#AAA'} />
                  <TextInput
                    style={[styles.searchInput, { color: isDark ? '#fff' : '#000' }]}
                    placeholder="Enter unique user ID..."
                    placeholderTextColor={isDark ? '#555' : '#AAA'}
                    value={userSearchTerm}
                    onChangeText={handleSearch}
                    autoCapitalize="none"
                  />
                </View>


                <ScrollView style={{ marginTop: 10 }} showsVerticalScrollIndicator={false}>
                  {isSearching ? (
                    <ActivityIndicator style={{ marginTop: 20 }} color="#007AFF" />
                  ) : (
                    <View>
                      {(() => {
                        const invitedIds = new Set(sessionInvitedUsers.map(u => u.id));

                        // Show sessionDiscoveredUsers as the base list
                        // Filter them based on keyword if search term is active, otherwise show all discovered
                        let displayList = sessionDiscoveredUsers;
                        if (userSearchTerm.length >= 2) {
                          displayList = sessionDiscoveredUsers.filter(u =>
                            u.name.toLowerCase().includes(userSearchTerm.toLowerCase()) ||
                            u.id.toLowerCase().includes(userSearchTerm.toLowerCase())
                          );
                        }

                        if (displayList.length === 0 && !isSearching) {
                          return (
                            <View style={styles.emptySearch}>
                              <ThemedText style={styles.emptySearchText}>
                                {userSearchTerm.length < 2 ? 'Type at least 2 characters to search' : 'No users found'}
                              </ThemedText>
                            </View>
                          );
                        }

                        return displayList.map((user) => {
                          const isAlreadyMember = activeGroup.members.some(m => m.id === user.id);
                          const isInvitedInSession = invitedIds.has(user.id);
                          const isInactive = isAlreadyMember || isInvitedInSession;
                          const isInviting = invitingUserId === user.id;

                          return (
                            <View key={user.id} style={[styles.searchResultItem, { borderBottomColor: isDark ? '#2C2C2E' : '#F9F9F9' }]}>
                              {user.avatarUrl ? (
                                <Image source={{ uri: user.avatarUrl }} style={{ width: 44, height: 44, borderRadius: 14 }} />
                              ) : (
                                <View style={[styles.searchAvatar, { backgroundColor: user.avatarColor || '#007AFF' }]}>
                                  <ThemedText style={styles.searchAvatarText}>{user.name.charAt(0)}</ThemedText>
                                </View>
                              )}
                              <View style={{ flex: 1, marginLeft: 12 }}>
                                <ThemedText style={styles.searchResultName}>{user.name}</ThemedText>
                                <ThemedText style={styles.searchResultId}>@{user.id}</ThemedText>
                              </View>
                              <TouchableOpacity
                                style={[
                                  styles.inviteSmallBtn,
                                  { backgroundColor: isInactive ? '#34C759' : '#007AFF', opacity: isInactive ? 0.8 : 1 }
                                ]}
                                onPress={() => !isInactive && !isInviting && sendInvite(user)}
                                disabled={isInactive || isInviting}
                              >
                                {isInviting ? (
                                  <ActivityIndicator size="small" color="#FFF" />
                                ) : (
                                  <ThemedText style={styles.inviteSmallBtnText}>
                                    {isAlreadyMember ? 'Member' : isInvitedInSession ? 'Invited' : 'Invite'}
                                  </ThemedText>
                                )}
                              </TouchableOpacity>
                            </View>
                          );
                        });
                      })()}
                    </View>
                  )}
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal >

        {/* GROUP INFO MODAL (WhatsApp Style) */}
        < Modal animationType="slide" transparent={true} visible={isGroupInfoVisible} >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF', height: height * 0.9 }]}>
              <View style={styles.modalHeader}>
                <ThemedText style={styles.modalTitle}>Group Info</ThemedText>
                <TouchableOpacity onPress={() => setIsGroupInfoVisible(false)}>
                  <IconSymbol name="plus" size={24} color={isDark ? '#555' : '#AAA'} style={{ transform: [{ rotate: '45deg' }] }} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
                {/* Header Info */}
                <View style={{ alignItems: 'center', marginBottom: 30 }}>
                  <TouchableOpacity onPress={handlePickGroupIcon} style={styles.avatarWrapper}>
                    <View style={[styles.avatarMain, { backgroundColor: Colors[isDark ? 'dark' : 'light'].surface, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8 }]}>
                      {isUploadingGroupIcon ? (
                        <ActivityIndicator color={Colors[isDark ? 'dark' : 'light'].primary} />
                      ) : activeGroup.groupIconUrl ? (
                        <Image source={{ uri: activeGroup.groupIconUrl }} style={styles.avatarImage} />
                      ) : (
                        <ThemedText style={[styles.avatarLetter, { color: Colors[isDark ? 'dark' : 'light'].primary }]}>
                          {activeGroup.name.charAt(0).toUpperCase()}
                        </ThemedText>
                      )}
                    </View>
                    <View style={[styles.editBadge, { backgroundColor: Colors[isDark ? 'dark' : 'light'].primary }]}>
                      <IconSymbol name="camera.fill" size={14} color="#FFF" />
                    </View>
                  </TouchableOpacity>
                </View>

                {activeGroup.createdBy === currentUser?.id ? (
                  <View style={[styles.menuBlock, { backgroundColor: Colors[isDark ? 'dark' : 'light'].surface, padding: 20, marginBottom: 25 }]}>
                    <ThemedText style={styles.inputLabel}>GROUP DETAILS</ThemedText>
                    <View style={styles.inputWrapper}>
                      <TextInput
                        style={[styles.onboardingInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#3A3A3C' : '#F2F2F7', backgroundColor: isDark ? '#000' : '#F8F9FA' }]}
                        placeholder="Group Name"
                        value={editGroupName}
                        onChangeText={setEditGroupName}
                      />
                    </View>

                    <View style={[styles.inputWrapper, { marginTop: 15 }]}>
                      <TextInput
                        style={[styles.onboardingInput, { color: isDark ? '#fff' : '#000', borderColor: isDark ? '#3A3A3C' : '#F2F2F7', backgroundColor: isDark ? '#000' : '#F8F9FA', height: 80, textAlignVertical: 'top', paddingTop: 12 }]}
                        placeholder="Add group description..."
                        value={editGroupDescription}
                        onChangeText={setEditGroupDescription}
                        multiline
                      />
                    </View>

                    <View style={[styles.settingsItem, { marginTop: 10, paddingVertical: 15 }]}>
                      <View style={{ flex: 1 }}>
                        <ThemedText style={{ fontWeight: '700', fontSize: 15 }}>Members can invite</ThemedText>
                        <ThemedText style={{ fontSize: 12, opacity: 0.5 }}>Allow others to add members</ThemedText>
                      </View>
                      <TouchableOpacity
                        onPress={() => setCanMembersInvite(!canMembersInvite)}
                        style={[styles.toggleSwitch, { backgroundColor: canMembersInvite ? '#34C759' : '#8E8E93' }]}
                      >
                        <View style={[styles.switchKnob, { marginLeft: canMembersInvite ? 20 : 2 }]} />
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      style={[styles.onboardingButton, { marginTop: 10, borderRadius: 16 }, isUpdatingGroup && { opacity: 0.7 }]}
                      onPress={handleEditGroup}
                      disabled={isUpdatingGroup}
                    >
                      {isUpdatingGroup ? (
                        <ActivityIndicator color="#FFF" size="small" />
                      ) : (
                        <ThemedText style={styles.onboardingButtonText}>Update Group Info</ThemedText>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={{ marginBottom: 30, alignItems: 'center' }}>
                    <ThemedText style={{ fontSize: 28, fontWeight: '900', letterSpacing: -0.5 }}>{activeGroup.name}</ThemedText>
                    <ThemedText style={{ marginTop: 8, opacity: 0.6, textAlign: 'center', paddingHorizontal: 40, fontSize: 15, lineHeight: 22 }}>
                      {activeGroup.description || 'Seamlessly splitting bills with the crew.'}
                    </ThemedText>
                  </View>
                )}

                <View style={{ paddingHorizontal: 5 }}>
                  <ThemedText style={styles.sectionHeading}>Members ({activeGroup.members.length})</ThemedText>
                  <View style={[styles.menuBlock, { backgroundColor: Colors[isDark ? 'dark' : 'light'].surface }]}>
                    {activeGroup.members.map((member, index) => (
                      <View key={member.id} style={[styles.settingsRow, index < activeGroup.members.length - 1 && { borderBottomWidth: 1, borderBottomColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}>
                        <UserAvatar userId={member.id} name={member.name} size={44} radius={18} />
                        <View style={{ flex: 1, marginLeft: 15 }}>
                          <ThemedText style={{ fontWeight: '700', fontSize: 16 }}>{member.name}</ThemedText>
                          <ThemedText style={{ fontSize: 12, opacity: 0.4, fontWeight: '600' }}>
                            {member.id === activeGroup.createdBy ? 'GROUP CREATOR' : 'MEMBER'}
                          </ThemedText>
                        </View>
                        {activeGroup.createdBy === currentUser?.id && member.id !== currentUser?.id && (
                          <TouchableOpacity onPress={() => handleRemoveMember(member.id)} style={[styles.iconSquare, { backgroundColor: '#FF3B3015' }]}>
                            <IconSymbol name="plus" size={18} color="#FF3B30" style={{ transform: [{ rotate: '45deg' }] }} />
                          </TouchableOpacity>
                        )}
                      </View>
                    ))}
                  </View>
                </View>

                {!isExited && (
                  <View style={{ marginTop: 35, paddingHorizontal: 5 }}>
                    <ThemedText style={[styles.sectionHeading, { color: '#FF3B30' }]}>Danger Zone</ThemedText>
                    <View style={[styles.menuBlock, { backgroundColor: Colors[isDark ? 'dark' : 'light'].surface }]}>
                      <TouchableOpacity
                        style={styles.settingsRow}
                        onPress={handleExitGroupPress}
                      >
                        <View style={[styles.iconSquare, { backgroundColor: '#FF3B3015' }]}>
                          <IconSymbol name="rectangle.portrait.and.arrow.right.fill" size={18} color="#FF3B30" />
                        </View>
                        <ThemedText style={{ flex: 1, fontWeight: '700', color: '#FF3B30' }}>Leave this Group</ThemedText>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

              </ScrollView>
            </View>
          </View>
        </Modal >

        {/* TRANSFER ADMIN MODAL */}
        < Modal animationType="slide" transparent={true} visible={isTransferAdminModalVisible} >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF', height: height * 0.7 }]}>
              <View style={styles.modalHeader}>
                <ThemedText style={styles.modalTitle}>New Admin</ThemedText>
                <TouchableOpacity onPress={() => setIsTransferAdminModalVisible(false)}>
                  <IconSymbol name="plus" size={24} color={isDark ? '#555' : '#AAA'} style={{ transform: [{ rotate: '45deg' }] }} />
                </TouchableOpacity>
              </View>

              <ThemedText style={{ fontSize: 15, opacity: 0.6, marginBottom: 20 }}>
                As the creator, you must transfer administrative power to another member before leaving.
              </ThemedText>

              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={[styles.menuBlock, { backgroundColor: isDark ? '#000' : '#F8F9FA' }]}>
                  {activeGroup?.members.filter(m => m.id !== currentUser?.id).map((member, index, arr) => (
                    <TouchableOpacity
                      key={member.id}
                      onPress={() => setSelectedNewAdminId(member.id)}
                      style={[
                        styles.settingsRow,
                        index < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: isDark ? '#2C2C2E' : '#F2F2F7' }
                      ]}
                    >
                      <UserAvatar userId={member.id} name={member.name} size={40} radius={14} />
                      <ThemedText style={{ flex: 1, marginLeft: 15, fontWeight: '700', fontSize: 16 }}>{member.name}</ThemedText>
                      <View style={[styles.selectionCircle, selectedNewAdminId === member.id && styles.selectionCircleActive]}>
                        {selectedNewAdminId === member.id && <View style={styles.selectionInner} />}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={[styles.onboardingButton, { marginTop: 20, backgroundColor: selectedNewAdminId ? '#0066FF' : '#8E8E93' }, isExitingGroup && { opacity: 0.7 }]}
                  onPress={() => performExit(selectedNewAdminId || undefined)}
                  disabled={!selectedNewAdminId || isExitingGroup}
                >
                  {isExitingGroup ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <ThemedText style={styles.onboardingButtonText}>Transfer and Exit</ThemedText>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ alignSelf: 'center', marginTop: 20, padding: 10 }}
                  onPress={() => performExit()}
                >
                  <ThemedText style={{ color: '#0066FF', fontWeight: '800' }}>Skip / Auto-pick First Member</ThemedText>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </Modal >
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex1: { flex: 1 },
  listContainer: { flex: 1, paddingHorizontal: 20, paddingTop: 10 },
  listScrollContent: { paddingBottom: 120 },
  header: { marginBottom: 20 },
  title: { fontWeight: '800', letterSpacing: -1, fontSize: 32 },

  // Brand / Header
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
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
    marginLeft: -20, // adjust for listContainer padding
    marginRight: -20,
  },
  brandIconWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    borderRadius: 16,
    gap: 12
  },
  logoImage: { width: 40, height: 40, borderRadius: 12 },
  logoTextContainer: { justifyContent: 'center' },
  logoName: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5, color: '#FFF' },
  logoSubtitle: { fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.7)', letterSpacing: 1, textTransform: 'uppercase' },

  // Search Bar
  mainSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 52,
    borderRadius: 16,
    gap: 12,
    borderWidth: 1
  },
  searchInput: { flex: 1, fontSize: 16, fontWeight: '600' },

  // Filters
  filtersContainer: { marginBottom: 20 },
  filterChip: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  filterChipActive: {
    backgroundColor: Colors.dark.primary,
  },
  filterChipText: { fontWeight: '700', fontSize: 14 },
  filterChipTextActive: { color: '#FFF' },

  // Group Cards
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 16
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', opacity: 0.4, textTransform: 'uppercase', letterSpacing: 1.5 },

  newGroupCard: {
    borderRadius: 24,
    marginBottom: 16,
    overflow: 'hidden',
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  groupCardContent: { flexDirection: 'row', alignItems: 'center', padding: 18 },
  newGroupIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  groupIconImage: { width: 60, height: 60 },
  groupInitial: { fontSize: 24, fontWeight: '800' },

  groupInfoContainer: { flex: 1, marginLeft: 16 },
  newGroupCardName: { fontSize: 18, fontWeight: '700', letterSpacing: -0.3 },
  newGroupCardSubtitle: { fontSize: 13, marginTop: 2, opacity: 0.6 },
  lastExpenseText: { fontSize: 11, marginTop: 4, opacity: 0.4, fontWeight: '600' },

  balanceContainer: { alignItems: 'flex-end', gap: 6 },
  balancePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1
  },
  balancePillText: { fontSize: 12, fontWeight: '800', letterSpacing: -0.2 },

  // FAB
  fab: {
    position: 'absolute',
    bottom: 30,
    right: 25,
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    zIndex: 100,
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    padding: 24,
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    paddingBottom: Platform.OS === 'ios' ? 60 : 40,
    minHeight: height * 0.4
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24
  },
  modalTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  modalInput: {
    height: 60,
    borderRadius: 20,
    paddingHorizontal: 20,
    fontSize: 17,
    fontWeight: '600',
    marginBottom: 20,
    borderWidth: 1.5
  },
  modalLabel: { fontSize: 12, fontWeight: '800', opacity: 0.4, letterSpacing: 1, marginBottom: 8, textTransform: 'uppercase' },

  // Onboarding
  onboardingContainer: { padding: 32, alignItems: 'center', paddingTop: 55, paddingBottom: 40 },
  onboardingIconContainer: {
    marginBottom: 36,
    width: 140,
    height: 140,
    borderRadius: 70,
    justifyContent: 'center',
    alignItems: 'center',
  },
  onboardingTitle: { fontSize: 34, fontWeight: '900', textAlign: 'center', marginBottom: 10, letterSpacing: -1 },
  onboardingSubtitle: { fontSize: 16, opacity: 0.55, textAlign: 'center', marginBottom: 36, lineHeight: 24, fontWeight: '500' },
  inputWrapper: { width: '100%', marginBottom: 20 },
  onboardingInput: {
    width: '100%',
    height: 60,
    borderRadius: 18,
    paddingHorizontal: 20,
    fontSize: 17,
    fontWeight: '600',
    borderWidth: 1.5,
  },
  onboardingButton: {
    backgroundColor: '#0066FF',
    width: '100%',
    height: 64,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4
  },
  onboardingButtonText: { color: '#fff', fontSize: 19, fontWeight: '800' },

  // Helpers
  emptyState: { alignItems: 'center', marginTop: 120, opacity: 0.8 },
  emptyText: { fontSize: 16, fontWeight: '600', marginTop: 20, textAlign: 'center', opacity: 0.3 },

  // Group Specific Styles (Active Group View)
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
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
  },
  backBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  groupNameText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5, color: '#FFF' },
  groupMetaText: { fontSize: 13, color: 'rgba(255,255,255,0.7)', fontWeight: '600' },
  sectionHeading: { fontSize: 13, fontWeight: '800', opacity: 0.4, textTransform: 'uppercase', letterSpacing: 1.5, marginTop: 30, marginBottom: 12, marginLeft: 10 },
  balanceRow: { flexDirection: 'row', gap: 15, marginTop: 10 },
  balanceCard: {
    flex: 1,
    padding: 18,
    borderRadius: 24,
    ...Shadows.small
  },
  balanceLabel: { fontSize: 13, fontWeight: '700', opacity: 0.8, textTransform: 'uppercase', letterSpacing: 0.5 },
  balanceValue: { fontSize: 26, fontWeight: '900', marginTop: 4 },

  addEntryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0066FF',
    padding: 20,
    borderRadius: 24,
    marginTop: 24,
    gap: 12,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10
  },
  addEntryText: { color: '#FFF', fontSize: 17, fontWeight: '800' },

  expenseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 20,
    marginBottom: 12,
    borderWidth: 1
  },
  expenseIcon: { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  expenseSubject: { fontSize: 17, fontWeight: '700' },
  expenseInfo: { fontSize: 13, marginTop: 2, fontWeight: '600' },
  expenseAmount: { fontSize: 18, fontWeight: '800' },

  // Others
  editBadgeSmall: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0066FF',
    borderWidth: 3,
    borderColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },

  // Restored missing styles with improved design
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  modeToggleBtn: { marginTop: 24, padding: 10 },
  modeToggleText: { color: '#0066FF', fontWeight: '700', fontSize: 15 },
  helpLink: { marginTop: 30, padding: 10 },
  helpLinkText: { color: Colors.dark.textSecondary, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  brandIcon: { flexDirection: 'row', alignItems: 'center' },
  logoDivider: { height: 1, backgroundColor: '#0066FF', width: '100%', opacity: 0.2, marginTop: -2 },
  groupIcon: { width: 50, height: 50, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  modalButtons: { flexDirection: 'row', gap: 12, marginTop: 20 },
  modalButton: { flex: 1, height: 56, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  cancelButton: { backgroundColor: '#F2F2F7' },
  createButton: { backgroundColor: '#0066FF' },
  cancelButtonText: { fontWeight: '700', color: '#1C1C1E' },
  createButtonText: { fontWeight: '700', color: '#FFF' },
  shareBtn: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  activeScrollContent: { paddingHorizontal: 20, paddingBottom: 120 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, marginTop: 4 },
  noTransactions: { paddingVertical: 60, alignItems: 'center', opacity: 0.5 },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  dateLabelContainer: {
    alignItems: 'center',
    marginVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5E7'
  },
  dateLabel: {
    fontSize: 12,
    fontWeight: '700',
    opacity: 0.4,
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingBottom: 8
  },
  modalKeyView: { width: '100%' },
  expenseModal: { padding: 24, borderTopLeftRadius: 36, borderTopRightRadius: 36, maxHeight: '90%' },
  billItemContainer: { paddingVertical: 24, borderBottomWidth: 1, borderColor: '#F2F2F7', marginBottom: 10 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  itemIndex: { fontSize: 11, fontWeight: '900', color: '#0066FF', letterSpacing: 1.5, textTransform: 'uppercase' },
  amountInputRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 2, borderColor: '#0066FF', paddingBottom: 8, marginBottom: 20 },
  currencySymbol: { fontSize: 32, fontWeight: '700', color: '#0066FF', marginRight: 10 },
  largeInput: { flex: 1, fontSize: 44, fontWeight: '800' },
  subjectInput: { height: 56, borderRadius: 16, paddingHorizontal: 16, fontSize: 16, fontWeight: '600', marginTop: 12 },
  splitToggleContainer: { flexDirection: 'row', backgroundColor: '#F2F2F7', borderRadius: 14, padding: 4, marginTop: 24, marginBottom: 16 },
  toggleOption: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 12 },
  toggleActive: { backgroundColor: '#FFF', ...Shadows.small },
  toggleText: { fontSize: 14, fontWeight: '700', opacity: 0.4 },
  toggleTextActive: { color: '#0066FF', opacity: 1 },
  membersArea: { marginTop: 16, paddingBottom: 10 },
  splitHeader: { marginBottom: 12, alignItems: 'flex-end' },
  remainingText: { fontSize: 13, fontWeight: '800', color: '#FF9500' },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 0.5, borderColor: '#F2F2F7' },
  memberInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  smallAvatar: { width: 36, height: 36, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F2F2F7' },
  smallAvatarText: { fontSize: 14, fontWeight: '800', opacity: 0.6 },
  memberName: { marginLeft: 14, fontSize: 16, fontWeight: '600' },
  selectionCircle: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#0066FF20', justifyContent: 'center', alignItems: 'center' },
  selectionCircleActive: { borderColor: '#0066FF' },
  selectionInner: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#0066FF' },
  percentageInputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F2F2F7', borderRadius: 12, paddingHorizontal: 12, width: 85, height: 44 },
  percentageInput: { flex: 1, textAlign: 'right', fontWeight: '800', fontSize: 17 },
  pctSign: { marginLeft: 4, fontWeight: '800', fontSize: 14, opacity: 0.5 },
  addItemBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 18, gap: 10, opacity: 0.9 },
  addItemText: { color: '#0066FF', fontWeight: '800', fontSize: 16 },
  submitExpenseBtn: { backgroundColor: '#0066FF', height: 64, borderRadius: 22, justifyContent: 'center', alignItems: 'center', marginTop: 30, ...Shadows.medium },
  submitExpenseText: { color: '#FFF', fontSize: 19, fontWeight: '800' },
  searchBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderRadius: 16, height: 54, backgroundColor: '#F2F2F7' },
  emptySearch: { paddingVertical: 60, alignItems: 'center' },
  emptySearchText: { opacity: 0.5, fontSize: 15, fontWeight: '600' },
  searchResultItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderColor: '#F2F2F7' },
  searchAvatar: { width: 44, height: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  searchAvatarText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  searchResultName: { fontSize: 17, fontWeight: '700' },
  searchResultId: { fontSize: 13, opacity: 0.6, fontWeight: '600', marginTop: 2 },
  inviteSmallBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: '#0066FF' },
  inviteSmallBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
    borderRadius: 16,
    gap: 10,
    marginTop: 12,
    borderWidth: 1,
    borderStyle: 'dashed'
  },
  syncButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#007AFF'
  },
  settingsItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 18, borderBottomWidth: 1, borderColor: '#F2F2F7' },
  toggleSwitch: { width: 50, height: 28, borderRadius: 14, justifyContent: 'center', paddingHorizontal: 2 },
  switchKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFF', ...Shadows.small },
  inputLabel: { fontSize: 11, fontWeight: '800', opacity: 0.4, letterSpacing: 1, textTransform: 'uppercase' },
  notificationBadgeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FF3B30',
    position: 'absolute',
    top: -5,
    right: -5,
    borderWidth: 2,
    borderColor: '#FFF',
    zIndex: 1
  },
  avatarWrapper: {
    padding: 6,
    borderRadius: 50,
    position: 'relative',
    alignSelf: 'center',
  },
  avatarMain: {
    width: 100,
    height: 100,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden'
  },
  avatarLetter: { fontSize: 36, fontWeight: '800' },
  avatarImage: { width: '100%', height: '100%' },
  editBadge: {
    position: 'absolute',
    bottom: 5,
    right: 5,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  menuBlock: {
    borderRadius: 24,
    marginBottom: 20,
    overflow: 'hidden'
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  iconSquare: {
    width: 40,
    height: 40,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center'
  }
});
