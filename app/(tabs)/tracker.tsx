import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
    StyleSheet,
    View,
    TouchableOpacity,
    ScrollView,
    Dimensions,
    TextInput,
    Modal,
    ActivityIndicator,
    Alert,
    Platform,
    KeyboardAvoidingView,
    LayoutAnimation,
    UIManager,
    AppState,
    AppStateStatus
} from 'react-native';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedExpandable } from '@/components/ui/animated-expandable';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useAuth } from '@/context/AuthContext';
import { useColorScheme } from '@/hooks/use-color-scheme';
import * as Haptics from 'expo-haptics';
import { useToast } from '@/components/ui/toast';
import { personalExpenseService, PersonalExpense } from '@/services/personalExpenseService';

const { width, height } = Dimensions.get('window');

export default function trackerScreen() {
    const { user } = useAuth();
    const colorScheme = useColorScheme();
    const isDark = colorScheme === 'dark';
    const { showToast } = useToast();

    const [expenses, setExpenses] = useState<PersonalExpense[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Bulk Transactions State
    const [pendingTransactions, setPendingTransactions] = useState<{
        id: string;
        amount: string;
        subject: string;
        type: 'SPEND' | 'GET';
        date: Date;
        dayInput: string;
    }[]>([{
        id: Math.random().toString(),
        amount: '',
        subject: '',
        type: 'SPEND',
        date: new Date(),
        dayInput: new Date().getDate().toString()
    }]);

    // Month Filtering
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear] = useState(new Date().getFullYear());
    // Issue #4: show all month data or just today + last transaction day
    const [showAllMonth, setShowAllMonth] = useState(false);
    // Issue #3: track which grouped card is expanded
    const [expandedTrackerKey, setExpandedTrackerKey] = useState<string | null>(null);

    // Used to force re-subscribe when app comes back from background
    const [listenerKey, setListenerKey] = useState(0);
    const appStateRef = useRef(AppState.currentState);

    // Re-subscribe to Firestore when app comes back to foreground
    useEffect(() => {
        const handleAppStateChange = (nextState: AppStateStatus) => {
            if (
                appStateRef.current.match(/inactive|background/) &&
                nextState === 'active'
            ) {
                // App came back to foreground — force listener re-subscription
                setListenerKey(k => k + 1);
            }
            appStateRef.current = nextState;
        };

        const sub = AppState.addEventListener('change', handleAppStateChange);
        return () => sub.remove();
    }, []);

    useEffect(() => {
        if (!user) return;

        setIsLoading(true);
        const unsubscribe = personalExpenseService.subscribeToUserExpenses(
            user.id,
            (fetched) => {
                setExpenses(fetched);
                setIsLoading(false);
            },
            () => {
                // On error, stop the spinner so the UI doesn't hang
                setIsLoading(false);
            }
        );

        return () => unsubscribe();
    }, [user, listenerKey]);

    const filteredExpenses = useMemo(() => {
        return expenses.filter(exp => {
            const d = exp.date?.toDate();
            if (!d) return false;
            return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
        });
    }, [expenses, selectedMonth, selectedYear]);

    const groupedExpenses = useMemo(() => {
        const groups: { [date: string]: PersonalExpense[] } = {};

        filteredExpenses.forEach(exp => {
            const date = exp.date?.toDate();
            if (!date) return;

            const dateStr = date.toLocaleDateString('en-US', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });

            if (!groups[dateStr]) groups[dateStr] = [];
            groups[dateStr].push(exp);
        });

        return Object.entries(groups).sort((a, b) => {
            return new Date(b[0]).getTime() - new Date(a[0]).getTime();
        });
    }, [filteredExpenses]);

    const stats = useMemo(() => {
        let income = 0;
        let spending = 0;
        filteredExpenses.forEach(e => {
            if (e.type === 'GET') income += e.amount;
            else spending += e.amount;
        });
        return { income, spending, balance: income - spending };
    }, [filteredExpenses]);

    const addAnotherRecord = () => {
        setPendingTransactions([
            ...pendingTransactions,
            {
                id: Math.random().toString(),
                amount: '',
                subject: '',
                type: 'SPEND',
                date: new Date(),
                dayInput: new Date().getDate().toString()
            }
        ]);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    };

    const removeRecord = (id: string) => {
        if (pendingTransactions.length === 1) return;
        setPendingTransactions(pendingTransactions.filter(p => p.id !== id));
    };

    const updateRecord = (id: string, updates: any) => {
        setPendingTransactions(pendingTransactions.map(p =>
            p.id === id ? { ...p, ...updates } : p
        ));
    };

    const handleAddTransaction = async () => {
        if (!user) return;

        // Validation & Date Application
        for (const p of pendingTransactions) {
            if (!p.amount || !p.subject) {
                showToast('Please fill amount and subject for all records', 'error');
                return;
            }

            const day = parseInt(p.dayInput);
            if (isNaN(day) || day < 1 || day > 31) {
                showToast(`Invalid day "${p.dayInput}". Please enter a valid date (1-31).`, 'error');
                return;
            }

            // Check if day is valid for the selected month (simple check)
            const testDate = new Date(p.date.getFullYear(), p.date.getMonth(), day);
            if (testDate.getMonth() !== p.date.getMonth()) {
                showToast(`Day ${day} is not valid for ${months[p.date.getMonth()]}`, 'error');
                return;
            }

            // Prevent future dates
            const now = new Date();
            if (testDate > now) {
                showToast("Cannot add transactions for future dates", 'error');
                return;
            }
        }

        try {
            setIsSubmitting(true);
            for (const p of pendingTransactions) {
                const finalDate = new Date(p.date);
                finalDate.setDate(parseInt(p.dayInput));

                await personalExpenseService.addExpense(
                    user.id,
                    parseFloat(p.amount),
                    p.subject,
                    p.type,
                    finalDate
                );
            }

            setPendingTransactions([{
                id: Math.random().toString(),
                amount: '',
                subject: '',
                type: 'SPEND',
                date: new Date(),
                dayInput: new Date().getDate().toString()
            }]);
            setIsModalVisible(false);
            showToast(`${pendingTransactions.length} records added!`, 'success');
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            showToast('Failed to add transactions', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = (id: string) => {
        Alert.alert('Delete', 'Delete this transaction?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: () => personalExpenseService.deleteExpense(id)
            }
        ]);
    };

    const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];

    if (isLoading) {
        return (
            <ThemedView style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#007AFF" />
            </ThemedView>
        );
    }

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: isDark ? '#0A0F1F' : '#FFF' }]}>
            {/* Header */}
            <View style={[styles.header, { backgroundColor: isDark ? '#0A0F1F' : '#F0F2F5' }]}>
                <View>
                    <ThemedText style={[styles.title, { color: isDark ? '#FFF' : '#0A0F1F' }]}>Expense Tracker</ThemedText>
                    {/* Issue #5: horizontal month chip picker */}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 8 }}>
                        {months.map((m, idx) => (
                            <TouchableOpacity
                                key={m}
                                onPress={() => {
                                    setSelectedMonth(idx);
                                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                }}
                                style={[
                                    styles.monthChip,
                                    { backgroundColor: selectedMonth === idx ? '#007AFF' : (isDark ? '#2C2C2E' : '#F2F2F7') }
                                ]}
                            >
                                <ThemedText style={[styles.monthChipText, { color: selectedMonth === idx ? '#FFF' : (isDark ? '#AAA' : '#555') }]}>
                                    {m.substring(0, 3)}
                                </ThemedText>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </View>
            </View>


            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

                {/* Stats Grid */}
                <View style={styles.statsGrid}>
                    <ThemedView style={[styles.statCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                        <View style={[styles.statIcon, { backgroundColor: '#34C75920' }]}>
                            <IconSymbol name="arrow.down.left" size={18} color="#34C759" />
                        </View>
                        <ThemedText style={styles.statLabel}>Income</ThemedText>
                        <ThemedText style={[styles.statValue, { color: '#34C759' }]}>₹{stats.income.toFixed(0)}</ThemedText>
                    </ThemedView>

                    <ThemedView style={[styles.statCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                        <View style={[styles.statIcon, { backgroundColor: '#FF3B3020' }]}>
                            <IconSymbol name="arrow.up.right" size={18} color="#FF3B30" />
                        </View>
                        <ThemedText style={styles.statLabel}>Spent</ThemedText>
                        <ThemedText style={[styles.statValue, { color: '#FF3B30' }]}>₹{stats.spending.toFixed(0)}</ThemedText>
                    </ThemedView>
                </View>

                <ThemedView style={[styles.balanceCard, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                    <View>
                        <ThemedText style={styles.balanceLabel}>Monthly Balance</ThemedText>
                        <ThemedText style={styles.balanceValue}>₹{stats.balance.toFixed(0)}</ThemedText>
                    </View>
                    <View style={[styles.balanceIndicator, { backgroundColor: stats.balance >= 0 ? '#34C759' : '#FF3B30' }]} />
                </ThemedView>

                {/* Issue #4 View All toggle */}
                <View style={styles.transactionsHeader}>
                    <ThemedText style={styles.sectionTitle}>Transactions</ThemedText>
                    <TouchableOpacity onPress={() => setShowAllMonth(v => !v)}>
                        <ThemedText style={[styles.viewAllText, { color: showAllMonth ? '#FF9500' : '#007AFF' }]}>
                            {showAllMonth ? 'Show Less' : 'View All'}
                        </ThemedText>
                    </TouchableOpacity>
                </View>

                {(() => {
                    // Issue #4: default = show only today + last transaction date; 'View All' shows full month
                    const today = new Date();
                    const todayStr = today.toDateString();

                    // Find the most recent date that is NOT today
                    const pastDates = [...new Set(
                        filteredExpenses
                            .map(e => e.date?.toDate())
                            .filter(d => d && d.toDateString() !== todayStr)
                            .map(d => d!.toDateString())
                    )].sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
                    const lastDayStr = pastDates[0] || null;

                    // Issue #3: group by subject (strip trailing suffixes) to merge split cards
                    const trackerGroups: Record<string, {
                        key: string; subject: string; type: 'SPEND' | 'GET';
                        totalAmount: number; rows: typeof filteredExpenses;
                    }> = {};

                    const visibleExpenses = showAllMonth
                        ? filteredExpenses
                        : filteredExpenses.filter(e => {
                            const d = e.date?.toDate();
                            if (!d) return false;
                            const ds = d.toDateString();
                            return ds === todayStr || ds === lastDayStr;
                        });

                    visibleExpenses.forEach(exp => {
                        // Clean subject: strip (X%) or "Split All" suffixes for grouping
                        const cleanSubject = exp.subject
                            .replace(/\s*\([^)]*%\)/g, '')
                            .replace('Split All', '')
                            .replace('Lent for:', '')
                            .replace('My share:', '')
                            .trim() || exp.subject;

                        const dateKey = exp.date?.toDate().toDateString() || 'unknown';
                        const key = `${cleanSubject}__${exp.type}__${dateKey}`;

                        if (!trackerGroups[key]) {
                            trackerGroups[key] = { key, subject: cleanSubject, type: exp.type, totalAmount: 0, rows: [] };
                        }
                        trackerGroups[key].totalAmount += exp.amount;
                        trackerGroups[key].rows.push(exp);
                    });

                    const sortedTrackerGroups = Object.values(trackerGroups).sort((a, b) => {
                        const tA = a.rows[0]?.date?.toMillis() || 0;
                        const tB = b.rows[0]?.date?.toMillis() || 0;
                        return tB - tA;
                    });

                    // Group by date label
                    const byDate: Record<string, typeof sortedTrackerGroups> = {};
                    sortedTrackerGroups.forEach(tg => {
                        const d = tg.rows[0]?.date?.toDate();
                        if (!d) return;
                        const label = d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
                        if (!byDate[label]) byDate[label] = [];
                        byDate[label].push(tg);
                    });

                    if (sortedTrackerGroups.length === 0) {
                        return (
                            <View style={styles.emptyContainer}>
                                <IconSymbol name="scroll.fill" size={48} color={isDark ? '#2C2C2E' : '#E5E5E7'} />
                                <ThemedText style={styles.emptyText}>
                                    {showAllMonth ? 'No transactions this month' : 'No recent transactions'}
                                </ThemedText>
                            </View>
                        );
                    }

                    return Object.entries(byDate).map(([dateTitle, dayGroups]) => (
                        <View key={dateTitle}>
                            <View style={styles.dateLabelContainer}>
                                <ThemedText style={styles.dateLabel}>{dateTitle}</ThemedText>
                            </View>
                            {dayGroups.map((tg) => {
                                const isExpanded = expandedTrackerKey === tg.key;
                                const isMulti = tg.rows.length > 1;

                                return (
                                    <TouchableOpacity
                                        key={tg.key}
                                        style={[styles.transactionItem, { backgroundColor: isDark ? '#1C1C1E' : '#FFF', flexDirection: 'column', alignItems: 'stretch', padding: 0, overflow: 'hidden' }]}
                                        onPress={() => {
                                            setExpandedTrackerKey(isExpanded ? null : tg.key);
                                        }}
                                        onLongPress={() => tg.rows.length === 1 && handleDelete(tg.rows[0].id)}
                                        activeOpacity={0.85}
                                    >
                                        {/* Summary row */}
                                        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 15 }}>
                                            <View style={[styles.transIcon, { backgroundColor: tg.type === 'GET' ? '#34C75915' : '#FF3B3015' }]}>
                                                <IconSymbol
                                                    name={tg.type === 'GET' ? 'plus.circle.fill' : 'minus.circle.fill'}
                                                    size={20}
                                                    color={tg.type === 'GET' ? '#34C759' : '#FF3B30'}
                                                />
                                            </View>
                                            <View style={[styles.transDetails, { marginLeft: 12 }]}>
                                                <ThemedText style={styles.transSubject}>{tg.subject}</ThemedText>
                                                <ThemedText style={styles.transDate}>
                                                    {isMulti ? `${tg.rows.length} entries` : tg.rows[0]?.date?.toDate().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}
                                                </ThemedText>
                                            </View>
                                            <ThemedText style={[styles.transAmount, { color: tg.type === 'GET' ? '#34C759' : isDark ? '#FFF' : '#000' }]}>
                                                {tg.type === 'GET' ? '+' : '-'}₹{tg.totalAmount.toFixed(0)}
                                            </ThemedText>
                                            {isMulti && (
                                                <IconSymbol
                                                    name={isExpanded ? 'chevron.up' : 'chevron.down'}
                                                    size={13}
                                                    color={isDark ? '#555' : '#BBB'}
                                                    style={{ marginLeft: 8 }}
                                                />
                                            )}
                                        </View>

                                        {/* Expanded rows */}
                                        <AnimatedExpandable expanded={isExpanded && isMulti} duration={350}>
                                            <View style={{ borderTopWidth: 1, borderTopColor: isDark ? '#2C2C2E' : '#F2F2F7', paddingHorizontal: 16, paddingBottom: 12 }}>
                                                {tg.rows.map((row, ri) => (
                                                    <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: ri < tg.rows.length - 1 ? 0.5 : 0, borderBottomColor: isDark ? '#2C2C2E' : '#F2F2F7' }}>
                                                        <ThemedText style={{ flex: 1, fontSize: 13, fontWeight: '600', opacity: 0.7 }}>{row.subject}</ThemedText>
                                                        <ThemedText style={{ fontWeight: '800', fontSize: 14, color: row.type === 'GET' ? '#34C759' : isDark ? '#FFF' : '#000' }}>
                                                            {row.type === 'GET' ? '+' : '-'}₹{row.amount.toFixed(0)}
                                                        </ThemedText>
                                                        <TouchableOpacity onPress={() => handleDelete(row.id)} style={{ marginLeft: 12 }}>
                                                            <IconSymbol name="trash.fill" size={14} color="#FF3B30" />
                                                        </TouchableOpacity>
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

            {/* Add Transaction Modal */}
            <Modal visible={isModalVisible} animationType="slide" transparent={true}>
                <View style={styles.modalOverlay}>
                    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalKeyView}>
                        <ThemedView style={[styles.modalContent, { backgroundColor: isDark ? '#1C1C1E' : '#FFF' }]}>
                            <View style={styles.modalHeader}>
                                <ThemedText style={styles.modalTitle}>New Transaction</ThemedText>
                                <TouchableOpacity onPress={() => setIsModalVisible(false)}>
                                    <IconSymbol name="xmark" size={20} color={isDark ? '#AAA' : '#888'} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: height * 0.7 }}>
                                {pendingTransactions.map((p, index) => (
                                    <View key={p.id} style={[styles.transactionRow, index > 0 && styles.rowDivider]}>
                                        <View style={styles.recordHeader}>
                                            <ThemedText style={styles.recordIndex}>Record #{index + 1}</ThemedText>
                                            {pendingTransactions.length > 1 && (
                                                <TouchableOpacity onPress={() => removeRecord(p.id)}>
                                                    <IconSymbol name="trash.fill" size={18} color="#FF3B30" />
                                                </TouchableOpacity>
                                            )}
                                        </View>

                                        <View style={styles.typeToggle}>
                                            <TouchableOpacity
                                                style={[styles.typeOption, p.type === 'SPEND' && styles.typeActiveSpend]}
                                                onPress={() => updateRecord(p.id, { type: 'SPEND' })}
                                            >
                                                <ThemedText style={[styles.typeText, p.type === 'SPEND' && styles.typeTextActive]}>Spent</ThemedText>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[styles.typeOption, p.type === 'GET' && styles.typeActiveGet]}
                                                onPress={() => updateRecord(p.id, { type: 'GET' })}
                                            >
                                                <ThemedText style={[styles.typeText, p.type === 'GET' && styles.typeTextActive]}>Got</ThemedText>
                                            </TouchableOpacity>
                                        </View>

                                        <View style={styles.dateGrid}>
                                            <View style={[styles.dateField, { flex: 0.8 }]}>
                                                <ThemedText style={styles.dateFieldLabel}>DAY</ThemedText>
                                                <TextInput
                                                    style={[styles.dateFieldInput, { color: isDark ? '#FFF' : '#000', borderColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}
                                                    placeholder="DD"
                                                    placeholderTextColor="#888"
                                                    keyboardType="numeric"
                                                    maxLength={2}
                                                    value={p.dayInput}
                                                    onChangeText={(txt) => {
                                                        // Allow any numeric input including empty string or "0"
                                                        const clean = txt.replace(/[^0-9]/g, '');
                                                        updateRecord(p.id, { dayInput: clean });
                                                    }}
                                                />
                                            </View>

                                            <View style={[styles.dateField, { flex: 1.2 }]}>
                                                <ThemedText style={styles.dateFieldLabel}>MONTH</ThemedText>
                                                <ScrollView
                                                    horizontal
                                                    showsHorizontalScrollIndicator={false}
                                                    style={styles.monthScroll}
                                                    contentContainerStyle={{ gap: 8 }}
                                                >
                                                    {months.map((m, mIdx) => (
                                                        <TouchableOpacity
                                                            key={m}
                                                            onPress={() => {
                                                                const newDate = new Date(p.date);
                                                                newDate.setMonth(mIdx);
                                                                updateRecord(p.id, { date: newDate });
                                                                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                                            }}
                                                            style={[
                                                                styles.monthChip,
                                                                p.date.getMonth() === mIdx && { backgroundColor: '#007AFF' }
                                                            ]}
                                                        >
                                                            <ThemedText style={[
                                                                styles.monthChipText,
                                                                p.date.getMonth() === mIdx && { color: '#FFF' }
                                                            ]}>
                                                                {m.substring(0, 3)}
                                                            </ThemedText>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </View>

                                            <View style={[styles.dateField, { flex: 0.8 }]}>
                                                <ThemedText style={styles.dateFieldLabel}>YEAR</ThemedText>
                                                <View style={[styles.dateFieldInput, { backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7', borderColor: 'transparent', justifyContent: 'center' }]}>
                                                    <ThemedText style={{ fontWeight: '700', fontSize: 13, opacity: 0.4, textAlign: 'center' }}>2026</ThemedText>
                                                </View>
                                            </View>
                                        </View>

                                        <TextInput
                                            style={[styles.input, { color: isDark ? '#FFF' : '#000', borderColor: isDark ? '#2C2C2E' : '#F2F2F7', marginTop: 10 }]}
                                            placeholder="Amount (₹)"
                                            placeholderTextColor="#888"
                                            keyboardType="numeric"
                                            value={p.amount}
                                            onChangeText={(txt) => updateRecord(p.id, { amount: txt })}
                                        />

                                        <TextInput
                                            style={[styles.input, { color: isDark ? '#FFF' : '#000', borderColor: isDark ? '#2C2C2E' : '#F2F2F7' }]}
                                            placeholder="What was this for?"
                                            placeholderTextColor="#888"
                                            value={p.subject}
                                            onChangeText={(txt) => updateRecord(p.id, { subject: txt })}
                                        />
                                    </View>
                                ))}

                                <TouchableOpacity style={styles.addMoreBtn} onPress={addAnotherRecord}>
                                    <IconSymbol name="plus.circle.fill" size={20} color="#007AFF" />
                                    <ThemedText style={styles.addMoreText}>Add Another Record</ThemedText>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.submitBtn, { backgroundColor: '#007AFF', marginTop: 20 }]}
                                    onPress={handleAddTransaction}
                                    disabled={isSubmitting}
                                >
                                    {isSubmitting ? (
                                        <ActivityIndicator color="#FFF" />
                                    ) : (
                                        <ThemedText style={styles.submitBtnText}>Add {pendingTransactions.length} Records</ThemedText>
                                    )}
                                </TouchableOpacity>
                            </ScrollView>
                        </ThemedView>
                    </KeyboardAvoidingView>
                </View>
            </Modal>
            {/* Floating Add Button */}
            <TouchableOpacity
                style={[styles.fabButton, { backgroundColor: '#007AFF' }]}
                onPress={() => setIsModalVisible(true)}
            >
                <IconSymbol name="plus" size={28} color="#FFF" />
            </TouchableOpacity>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    scrollContent: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 20,
        paddingHorizontal: 25,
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
    title: { fontSize: 26, fontWeight: '900' },
    monthSelector: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    monthText: { fontSize: 14, color: '#888', marginRight: 4, fontWeight: '600' },
    fabButton: {
        position: 'absolute',
        bottom: 30,
        right: 25,
        width: 60,
        height: 60,
        borderRadius: 30,
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 }
    },
    statsGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 15 },
    statCard: { width: (width - 55) / 2, padding: 15, borderRadius: 24, elevation: 2, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    statIcon: { width: 32, height: 32, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
    statLabel: { fontSize: 12, opacity: 0.6, marginBottom: 4 },
    statValue: { fontSize: 18, fontWeight: '800' },
    balanceCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderRadius: 24, marginBottom: 30, elevation: 2, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    balanceLabel: { fontSize: 13, opacity: 0.6, marginBottom: 2 },
    balanceValue: { fontSize: 24, fontWeight: '800' },
    balanceIndicator: { width: 6, height: 35, borderRadius: 3 },
    transactionsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
    sectionTitle: { fontSize: 18, fontWeight: '700' },
    viewAllText: { fontSize: 13, color: '#007AFF', fontWeight: '600' },
    transactionItem: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 20, marginBottom: 12, elevation: 1, shadowOpacity: 0.03, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
    transIcon: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
    transDetails: { flex: 1 },
    transSubject: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
    transDate: { fontSize: 12, opacity: 0.5 },
    transAmount: { fontSize: 16, fontWeight: '700' },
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
    emptyContainer: { alignItems: 'center', marginTop: 40, opacity: 0.5 },
    emptyText: { marginTop: 15, fontSize: 15 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalKeyView: { width: '100%' },
    modalContent: { borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 25, paddingBottom: Platform.OS === 'ios' ? 40 : 25 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 25 },
    modalTitle: { fontSize: 20, fontWeight: '800' },
    typeToggle: { flexDirection: 'row', backgroundColor: '#F2F2F7', borderRadius: 16, padding: 4, marginBottom: 20 },
    typeOption: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 12 },
    typeActiveSpend: { backgroundColor: '#FF3B30' },
    typeActiveGet: { backgroundColor: '#34C759' },
    typeText: { fontSize: 15, fontWeight: '600', color: '#888' },
    typeTextActive: { color: '#FFF' },
    input: { borderWidth: 1.5, borderRadius: 16, padding: 16, fontSize: 16, marginBottom: 15 },
    submitBtn: { padding: 18, borderRadius: 20, alignItems: 'center', marginTop: 10 },
    submitBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
    transactionRow: { marginBottom: 20 },
    rowDivider: { borderTopWidth: 1, borderTopColor: '#F2F2F7', paddingTop: 20 },
    recordHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
    recordIndex: { fontSize: 14, fontWeight: '700', opacity: 0.5 },
    addMoreBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 15, borderRadius: 16, borderStyle: 'dashed', borderWidth: 1.5, borderColor: '#007AFF' },
    addMoreText: { color: '#007AFF', fontWeight: '700', marginLeft: 8 },
    dateGrid: { flexDirection: 'row', gap: 10, marginBottom: 15, alignItems: 'center' },
    dateField: {},
    dateFieldLabel: { fontSize: 10, fontWeight: '800', opacity: 0.4, marginBottom: 6, letterSpacing: 0.5 },
    dateFieldInput: { height: 44, borderRadius: 12, borderWidth: 1.5, textAlign: 'center', fontSize: 14, fontWeight: '700' },
    monthScroll: { height: 44 },
    monthChip: { paddingHorizontal: 12, height: 36, borderRadius: 10, backgroundColor: 'rgba(142, 142, 147, 0.1)', justifyContent: 'center', marginVertical: 4 },
    monthChipText: { fontSize: 12, fontWeight: '700' }
});
