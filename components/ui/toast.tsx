import React, { useState, useCallback, createContext, useContext, useRef } from 'react';
import { StyleSheet, View, Animated, Dimensions, Platform } from 'react-native';
import { ThemedText } from '../themed-text';
import { IconSymbol } from './icon-symbol';

const { width } = Dimensions.get('window');

interface ToastContextType {
    showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(-120)).current;
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
        // Cancel any pending hide
        if (timeoutRef.current) clearTimeout(timeoutRef.current);

        setToast({ message, type });

        // Reset → animate in
        fadeAnim.setValue(0);
        slideAnim.setValue(-120);

        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 280, useNativeDriver: true }),
            Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 45, useNativeDriver: true }),
        ]).start();

        // Auto-hide after 3s
        timeoutRef.current = setTimeout(() => {
            Animated.parallel([
                Animated.timing(fadeAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
                Animated.timing(slideAnim, { toValue: -120, duration: 280, useNativeDriver: true }),
            ]).start(() => setToast(null));
        }, 3000);
    }, []);

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            {/* Fix #3: Render directly (not inside Modal) so it NEVER blocks touches underneath */}
            {toast && (
                <Animated.View
                    pointerEvents="none"  // toast itself is non-interactive — never blocks taps
                    style={[
                        styles.toastContainer,
                        {
                            opacity: fadeAnim,
                            transform: [{ translateY: slideAnim }],
                            backgroundColor:
                                toast.type === 'success' ? '#4CD964' :
                                    toast.type === 'error' ? '#FF3B30' : '#007AFF',
                        }
                    ]}
                >
                    <IconSymbol
                        name={
                            toast.type === 'success' ? 'checkmark.circle.fill' :
                                toast.type === 'error' ? 'exclamationmark.triangle.fill' : 'info.circle.fill'
                        }
                        size={20}
                        color="#FFF"
                    />
                    <ThemedText style={styles.toastText}>{toast.message}</ThemedText>
                </Animated.View>
            )}
        </ToastContext.Provider>
    );
}

export function useToast() {
    const context = useContext(ToastContext);
    if (!context) throw new Error('useToast must be used within a ToastProvider');
    return context;
}

const styles = StyleSheet.create({
    toastContainer: {
        position: 'absolute',
        top: Platform.OS === 'ios' ? 60 : 44,
        left: 20,
        right: 20,
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        borderRadius: 16,
        zIndex: 99999,
        elevation: 12,
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 10 },
                shadowOpacity: 0.18,
                shadowRadius: 16,
            },
        }),
    },
    toastText: {
        color: '#FFF',
        fontSize: 14,
        fontWeight: '700',
        marginLeft: 12,
        flex: 1,
    },
});
