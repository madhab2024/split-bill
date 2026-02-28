import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { groupService } from '@/services/groupService';
import { authService } from '@/services/authService';
import { ThemedText } from '@/components/themed-text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useToast } from '@/components/ui/toast';

export default function JoinScreen() {
    const { groupId } = useLocalSearchParams<{ groupId: string }>();
    const router = useRouter();
    const { showToast } = useToast();

    useEffect(() => {
        async function processJoin() {
            if (!groupId) {
                router.replace('/(tabs)');
                return;
            }

            try {
                // 1. Check if user is onboarded
                const user = await authService.getUser();

                if (!user) {
                    // If not onboarded, we still send to home, 
                    // but we can pass the groupId so home knows to join after onboarding
                    router.replace({
                        pathname: '/(tabs)',
                        params: { joinGroupId: groupId }
                    });
                    return;
                }

                // 2. Join the group
                await groupService.joinGroup(groupId, user.id, user.name);
                showToast('Joined group successfully!', 'success');

                // 3. Success! Redirect to home to see the group
                router.replace('/(tabs)');
            } catch (error) {
                showToast('Could not join group. Expired or invalid link.', 'error');
                router.replace('/(tabs)');
            }
        }

        processJoin();
    }, [groupId]);

    return (
        <SafeAreaView style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8F9FA' }}>
            <ActivityIndicator size="large" color="#007AFF" />
            <ThemedText style={{ marginTop: 20, fontWeight: '600', opacity: 0.6 }}>
                Joining group...
            </ThemedText>
        </SafeAreaView>
    );
}
