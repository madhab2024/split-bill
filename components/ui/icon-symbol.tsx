// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { SymbolWeight, SymbolViewProps } from 'expo-symbols';
import { ComponentProps } from 'react';
import { OpaqueColorValue, type StyleProp, type TextStyle } from 'react-native';

type IconMapping = Record<SymbolViewProps['name'], ComponentProps<typeof MaterialIcons>['name']>;
type IconSymbolName = keyof typeof MAPPING;

/**
 * Add your SF Symbols to Material Icons mappings here.
 * - see Material Icons in the [Icons Directory](https://icons.expo.fyi).
 * - see SF Symbols in the [SF Symbols](https://developer.apple.com/sf-symbols/) app.
 */
const MAPPING = {
  'house.fill': 'home',
  'paperplane.fill': 'send',
  'chevron.left.forwardslash.chevron.right': 'code',
  'chevron.right': 'chevron-right',
  'plus': 'add',
  'minus': 'remove',
  'dollarsign.circle': 'currency-rupee',
  'dollarsign.circle.fill': 'currency-rupee',
  'clock.fill': 'history',
  'bell.fill': 'notifications',
  'bell.slash.fill': 'notifications-off',
  'rectangle.portrait.and.arrow.right': 'logout',
  'person.badge.plus.fill': 'person-add',
  'link': 'link',
  'xmark.circle.fill': 'cancel',
  'magnifyingglass': 'search',
  'person.crop.circle.badge.exclamationmark': 'person-off',
  'plus.circle.fill': 'add-circle',
  'minus.circle.fill': 'remove-circle',
  'chevron.left': 'chevron-left',
  'chevron.down': 'keyboard-arrow-down',
  'person.fill': 'person',
  'moon.fill': 'dark-mode',
  'arrow.left.square.fill': 'logout',
  'command': 'settings-applications',
  'arrow.clockwise': 'refresh',
  'trash.fill': 'delete',
  'chart.bar.fill': 'bar-chart',
  'arrow.down.left': 'south-west',
  'arrow.up.right': 'north-east',
  'scroll.fill': 'receipt-long',
  'xmark': 'close',
} as IconMapping;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 * This ensures a consistent look across platforms, and optimal resource usage.
 * Icon `name`s are based on SF Symbols and require manual mapping to Material Icons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name]} style={style} />;
}
