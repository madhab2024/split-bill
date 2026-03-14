import React, { useEffect, useRef } from 'react';
import { Animated, TouchableOpacity, View, StyleSheet } from 'react-native';
import { IconSymbol } from './icon-symbol';

interface AnimatedCheckboxProps {
    checked: boolean;
    onPress: () => void;
    color?: string;
    size?: number;
    square?: boolean; // true = rounded square (checkbox), false = circle (radio)
}

export function AnimatedCheckbox({
    checked,
    onPress,
    color = '#0066FF',
    size = 26,
    square = true,
}: AnimatedCheckboxProps) {
    const scale = useRef(new Animated.Value(checked ? 1 : 0)).current;
    const bgOpacity = useRef(new Animated.Value(checked ? 1 : 0)).current;
    const bounceScale = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (checked) {
            // Bounce the outer box slightly, then fill it and pop in the checkmark
            Animated.sequence([
                Animated.timing(bounceScale, {
                    toValue: 0.88,
                    duration: 80,
                    useNativeDriver: true,
                }),
                Animated.parallel([
                    Animated.spring(bounceScale, {
                        toValue: 1,
                        friction: 4,
                        tension: 200,
                        useNativeDriver: true,
                    }),
                    Animated.timing(bgOpacity, {
                        toValue: 1,
                        duration: 120,
                        useNativeDriver: false,
                    }),
                    Animated.spring(scale, {
                        toValue: 1,
                        friction: 5,
                        tension: 300,
                        useNativeDriver: true,
                    }),
                ]),
            ]).start();
        } else {
            // Quick fade out
            Animated.parallel([
                Animated.timing(scale, {
                    toValue: 0,
                    duration: 100,
                    useNativeDriver: true,
                }),
                Animated.timing(bgOpacity, {
                    toValue: 0,
                    duration: 120,
                    useNativeDriver: false,
                }),
                Animated.spring(bounceScale, {
                    toValue: 1,
                    friction: 5,
                    tension: 200,
                    useNativeDriver: true,
                }),
            ]).start();
        }
    }, [checked]);

    const borderRadius = square ? size * 0.22 : size / 2;
    const iconSize = size * 0.55;

    const bgColor = bgOpacity.interpolate({
        inputRange: [0, 1],
        outputRange: ['transparent', color],
    });

    return (
        <TouchableOpacity onPress={onPress} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Animated.View
                style={[
                    styles.box,
                    {
                        width: size,
                        height: size,
                        borderRadius,
                        borderColor: color,
                        backgroundColor: bgColor,
                        borderWidth: 2,
                        transform: [{ scale: bounceScale }],
                    },
                ]}
            >
                <Animated.View style={{ transform: [{ scale }], opacity: scale }}>
                    <IconSymbol name="checkmark" size={iconSize} color="#FFF" />
                </Animated.View>
            </Animated.View>
        </TouchableOpacity>
    );
}

/** Animated radio dot — for single-select */
export function AnimatedRadio({
    selected,
    onPress,
    color = '#0066FF',
    size = 26,
}: {
    selected: boolean;
    onPress: () => void;
    color?: string;
    size?: number;
}) {
    const scale = useRef(new Animated.Value(selected ? 1 : 0)).current;
    const ringScale = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (selected) {
            Animated.sequence([
                Animated.timing(ringScale, { toValue: 1.15, duration: 80, useNativeDriver: true }),
                Animated.spring(ringScale, { toValue: 1, friction: 4, tension: 200, useNativeDriver: true }),
            ]).start();
            Animated.spring(scale, { toValue: 1, friction: 5, tension: 300, useNativeDriver: true }).start();
        } else {
            Animated.timing(scale, { toValue: 0, duration: 100, useNativeDriver: true }).start();
            Animated.spring(ringScale, { toValue: 1, friction: 5, tension: 200, useNativeDriver: true }).start();
        }
    }, [selected]);

    return (
        <TouchableOpacity onPress={onPress} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Animated.View
                style={{
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    borderWidth: 2,
                    borderColor: color,
                    justifyContent: 'center',
                    alignItems: 'center',
                    transform: [{ scale: ringScale }],
                }}
            >
                <Animated.View
                    style={{
                        width: size * 0.52,
                        height: size * 0.52,
                        borderRadius: size,
                        backgroundColor: color,
                        transform: [{ scale }],
                        opacity: scale,
                    }}
                />
            </Animated.View>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    box: {
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
});
