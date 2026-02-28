import { useState, useEffect } from 'react';
import { authService } from '@/services/authService';
import { UserSchema } from '@/services/schema';

export function useAuth() {
    const [user, setUser] = useState<UserSchema | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function checkUser() {
            try {
                const userData = await authService.getUser();
                setUser(userData);
            } catch (e) {
                setUser(null);
            } finally {
                setIsLoading(false);
            }
        }
        checkUser();
    }, []);

    return { user, isLoading };
}
