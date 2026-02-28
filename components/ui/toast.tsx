import React, { useState, useCallback, createContext, useContext } from 'react';
import { StyleSheet, View, Animated, Dimensions, Platform, Modal, TouchableWithoutFeedback } from 'react-native';
import { ThemedText } from '../themed-text';
import { IconSymbol } from './icon-symbol';

const { width } = Dimensions.get('window');

interface ToastContextType {
    showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const fadeAnim = React.useRef(new Animated.Value(0)).current;
    const slideAnim = React.useRef(new Animated.Value(-100)).current;

    const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
        setToast({ message, type });

        // Reset animations
        fadeAnim.setValue(0);
        slideAnim.setValue(-100);

        // Animate In
        Animated.parallel([
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 300,
                useNativeDriver: true,
            }),
            Animated.spring(slideAnim, {
                toValue: 20,
                friction: 8,
                tension: 40,
                useNativeDriver: true,
            }),
        ]).start();

        // Animate Out after 3 seconds
        setTimeout(() => {
            Animated.parallel([
                Animated.timing(fadeAnim, {
                    toValue: 0,
                    duration: 300,
                    useNativeDriver: true,
                }),
                Animated.timing(slideAnim, {
                    toValue: -100,
                    duration: 300,
                    useNativeDriver: true,
                }),
            ]).start(() => {
                setToast(null);
            });
        }, 3000);
    }, []);

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            <Modal
                transparent={true}
                visible={!!toast}
                animationType="none"
                pointerEvents="box-none"
                onRequestClose={() => setToast(null)}
            >
                <View style={styles.modalOverlay} pointerEvents="box-none">
                    {toast && (
                        <Animated.View
                            style={[
                                styles.toastContainer,
                                {
                                    opacity: fadeAnim,
                                    transform: [{ translateY: slideAnim }],
                                    backgroundColor: toast.type === 'success' ? '#4CD964' : toast.type === 'error' ? '#FF3B30' : '#007AFF'
                                }
                            ]}
                        >
                            <IconSymbol
                                name={toast.type === 'success' ? 'checkmark.circle.fill' : toast.type === 'error' ? 'exclamationmark.triangle.fill' : 'info.circle.fill'}
                                size={20}
                                color="#FFF"
                            />
                            <ThemedText style={styles.toastText}>{toast.message}</ThemedText>
                        </Animated.View>
                    )}
                </View>
            </Modal>
        </ToastContext.Provider>
    );
}

export function useToast() {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast must be used within a ToastProvider');
    }
    return context;
}

const styles = StyleSheet.create({
    toastContainer: {
        position: 'absolute',
        top: Platform.OS === 'ios' ? 60 : 40,
        left: 20,
        right: 20,
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        borderRadius: 16,
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 10 },
                shadowOpacity: 0.15,
                shadowRadius: 15,
            },
            android: {
                elevation: 10,
            }
        }),
        zIndex: 9999,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    toastText: {
        color: '#FFF',
        fontSize: 14,
        fontWeight: '700',
        marginLeft: 12,
        flex: 1,
    }
});
