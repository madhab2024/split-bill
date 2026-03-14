import React, { useState, useRef, useEffect } from 'react';
import { Animated, View, StyleSheet } from 'react-native';

interface AnimatedExpandableProps {
    expanded: boolean;
    children: React.ReactNode;
    duration?: number;
}

export function AnimatedExpandable({ expanded, children, duration = 400 }: AnimatedExpandableProps) {
    const [contentHeight, setContentHeight] = useState(0);
    const animatedHeight = useRef(new Animated.Value(0)).current;
    const opacity = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (contentHeight > 0) {
            Animated.parallel([
                Animated.timing(animatedHeight, {
                    toValue: expanded ? contentHeight : 0,
                    duration,
                    useNativeDriver: false, // height cannot use native driver
                }),
                Animated.timing(opacity, {
                    toValue: expanded ? 1 : 0,
                    duration: duration - 100,
                    useNativeDriver: false,
                })
            ]).start();
        }
    }, [expanded, contentHeight, duration]);

    // Handle immediate expand if measured after expanded prop is true
    useEffect(() => {
        if (expanded && contentHeight > 0 && (animatedHeight as any)._value === 0) {
            animatedHeight.setValue(contentHeight);
            opacity.setValue(1);
        }
    }, [contentHeight]);


    return (
        <Animated.View style={[styles.hiddenContainer, { height: animatedHeight, opacity }]}>
            <View
                style={styles.absoluteContent}
                onLayout={(e) => {
                    const height = e.nativeEvent.layout.height;
                    if (height > 0 && contentHeight !== height) {
                        setContentHeight(height);
                        // If it should start expanded, set it immediately without animating
                        if (expanded && (animatedHeight as any)._value === 0) {
                            animatedHeight.setValue(height);
                            opacity.setValue(1);
                        }
                    }
                }}
            >
                {children}
            </View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    hiddenContainer: {
        overflow: 'hidden',
        width: '100%',
    },
    absoluteContent: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
    }
});
