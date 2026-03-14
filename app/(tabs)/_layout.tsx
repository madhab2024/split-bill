import React, { useRef, useState, useEffect } from 'react';
import {
  Animated,
  BackHandler,
  Dimensions,
  PanResponder,
  View,
  TouchableOpacity,
  Platform,
  StyleSheet,
  Text,
} from 'react-native';
import * as Haptics from 'expo-haptics';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAuth } from '@/context/AuthContext';

// Import all tab screens directly
import HomeScreen from './index';
import TrackerScreen from './tracker';
import NotificationsScreen from './notifications';
import ProfileScreen from './profile';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const NUM_TABS = 4;

const TABS = [
  { name: 'Split', icon: 'dollarsign.circle.fill', component: HomeScreen },
  { name: 'Tracker', icon: 'chart.bar.fill', component: TrackerScreen },
  { name: 'Alerts', icon: 'bell.fill', component: NotificationsScreen },
  { name: 'Profile', icon: 'person.fill', component: ProfileScreen },
] as const;

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const { user, isLoading } = useAuth();

  const [activeTab, setActiveTab] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const currentIndexRef = useRef(0);
  const isSwipingRef = useRef(false);

  // Snap to a specific tab with spring animation
  const snapTo = (index: number, fromSwipe = false) => {
    const clamped = Math.max(0, Math.min(NUM_TABS - 1, index));
    if (fromSwipe && clamped !== currentIndexRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    currentIndexRef.current = clamped;
    setActiveTab(clamped);
    Animated.spring(translateX, {
      toValue: -clamped * SCREEN_WIDTH,
      useNativeDriver: true,
      tension: 68,
      friction: 11,
    }).start();
  };

  // Fix #4 & #5: Android hardware back button support
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (currentIndexRef.current > 0) {
        // Go to previous tab (LIFO stack behaviour)
        snapTo(currentIndexRef.current - 1);
        return true; // consumed — don't exit app
      }
      // On tab 0 (Split/home): allow system to handle (minimize / exit)
      return false;
    });
    return () => handler.remove();
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      // Capture only clear horizontal moves, let ScrollViews take vertical
      onMoveShouldSetPanResponder: (_, { dx, dy, moveX }) => {
        const isHorizontal = Math.abs(dx) > Math.abs(dy) * 1.5;
        const hasMoved = Math.abs(dx) > 12;
        // Avoid capturing when near screen edges (back gesture zone on iOS)
        const notEdge = moveX > 20 && moveX < SCREEN_WIDTH - 20;
        return isHorizontal && hasMoved && notEdge;
      },
      onPanResponderGrant: () => {
        isSwipingRef.current = true;
      },
      onPanResponderMove: (_, { dx }) => {
        const base = -currentIndexRef.current * SCREEN_WIDTH;
        // Apply a rubber-band effect at the edges
        let newX = base + dx;
        if (newX > 0) newX = dx * 0.2;                          // rubber-band at start
        if (newX < -(NUM_TABS - 1) * SCREEN_WIDTH)
          newX = -(NUM_TABS - 1) * SCREEN_WIDTH + (newX + (NUM_TABS - 1) * SCREEN_WIDTH) * 0.2;
        translateX.setValue(newX);
      },
      onPanResponderRelease: (_, { dx, vx }) => {
        isSwipingRef.current = false;
        const threshold = SCREEN_WIDTH * 0.28;
        const cur = currentIndexRef.current;
        if (dx < -threshold || vx < -0.6) {
          snapTo(cur + 1, true);
        } else if (dx > threshold || vx > 0.6) {
          snapTo(cur - 1, true);
        } else {
          snapTo(cur, false); // snap back
        }
      },
      onPanResponderTerminate: () => {
        isSwipingRef.current = false;
        snapTo(currentIndexRef.current, false);
      },
    })
  ).current;

  const shouldHideTabs = isLoading || !user;
  const tint = Colors[isDark ? 'dark' : 'light'].tint;
  const muted = Colors[isDark ? 'dark' : 'light'].tabIconDefault;

  return (
    <View style={{ flex: 1 }}>
      {/* Pager */}
      <View style={{ flex: 1, overflow: 'hidden' }} {...panResponder.panHandlers}>
        <Animated.View
          style={{
            flexDirection: 'row',
            width: SCREEN_WIDTH * NUM_TABS,
            flex: 1,
            transform: [{ translateX }],
          }}
        >
          {TABS.map((tab, index) => (
            <View key={index} style={{ width: SCREEN_WIDTH, flex: 1 }}>
              <tab.component />
            </View>
          ))}
        </Animated.View>
      </View>

      {/* Bottom Tab Bar */}
      {!shouldHideTabs && (
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: isDark ? '#000' : '#FFF',
              borderTopColor: isDark ? '#1C1C1E' : '#F2F2F7',
            },
          ]}
        >
          {TABS.map((tab, index) => {
            const isActive = activeTab === index;
            return (
              <TouchableOpacity
                key={index}
                style={styles.tabItem}
                onPress={() => snapTo(index)}
                activeOpacity={0.7}
              >
                <IconSymbol
                  size={26}
                  name={tab.icon as any}
                  color={isActive ? tint : muted}
                />
                <Text
                  style={{
                    fontSize: 10,
                    marginTop: 3,
                    fontWeight: isActive ? '700' : '500',
                    color: isActive ? tint : muted,
                  }}
                >
                  {tab.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    height: Platform.OS === 'ios' ? 88 : 68,
    paddingBottom: Platform.OS === 'ios' ? 30 : 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    elevation: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
