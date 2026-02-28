import { Platform } from 'react-native';

const tintColorLight = '#0066FF';
const tintColorDark = '#3399FF';

export const Colors = {
  light: {
    text: '#1C1C1E',
    textSecondary: '#636366',
    background: '#F2F2F7',
    surface: '#FFFFFF',
    border: '#E5E5EA',
    card: '#FFFFFF',
    tint: tintColorLight,
    icon: '#8E8E93',
    tabIconDefault: '#8E8E93',
    tabIconSelected: tintColorLight,
    success: '#34C759',
    error: '#FF3B30',
    warning: '#FF9500',
    info: '#007AFF',
    primary: tintColorLight,
  },
  dark: {
    text: '#F2F2F7',
    textSecondary: '#8E8E93',
    background: '#000000',
    surface: '#1C1C1E',
    border: '#2C2C2E',
    card: '#1C1C1E',
    tint: tintColorDark,
    icon: '#8E8E93',
    tabIconDefault: '#8E8E93',
    tabIconSelected: tintColorDark,
    success: '#32D74B',
    error: '#FF453A',
    warning: '#FF9F0A',
    info: '#0A84FF',
    primary: tintColorDark,
  },
};

export const Fonts = {
  regular: 'System',
  medium: Platform.select({ ios: 'System', android: 'System', default: 'System' }),
  bold: Platform.select({ ios: 'System', android: 'System', default: 'System' }),
  heavy: Platform.select({ ios: 'System', android: 'System', default: 'System' }),
};

export const Shadows = {
  small: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  medium: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  large: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
};

export const DEFAULT_AVATARS = [
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232769/download_6_wq0509.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232769/download_3_qqqihh.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232769/download_5_b4hz4p.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232770/download_4_wut0mb.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232770/download_2_djzbh9.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232770/images_h4sesi.png',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232770/images_2_ogduts.jpg',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232771/download_zcagiw.png',
  'https://res.cloudinary.com/dz5grploq/image/upload/v1772232771/download_1_vxgs1z.jpg'
];
