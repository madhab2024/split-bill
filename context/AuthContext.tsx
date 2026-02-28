import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '@/services/authService';
import { UserSchema } from '@/services/schema';

interface AuthContextType {
    user: UserSchema | null;
    isLoading: boolean;
    login: (username: string) => Promise<void>;
    setUser: (username: string, name: string, email?: string) => Promise<void>;
    updateUser: (updates: Partial<UserSchema>) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUserState] = useState<UserSchema | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        checkUser();
    }, []);

    async function checkUser() {
        try {
            const userData = await authService.getUser();
            setUserState(userData);
        } catch (e) {
            setUserState(null);
        } finally {
            setIsLoading(false);
        }
    }

    const login = async (username: string) => {
        const userData = await authService.login(username);
        setUserState(userData);
    };

    const setUser = async (username: string, name: string, email?: string) => {
        const userData = await authService.setUser(username, name, email);
        setUserState(userData);
    };

    const logout = async () => {
        await authService.logout();
        setUserState(null);
    };

    const updateUser = async (updates: Partial<UserSchema>) => {
        if (!user) return;
        try {
            await authService.updateUser(user.id, updates);
            setUserState({ ...user, ...updates });
        } catch (e) {
            console.error('Context update failed', e);
            throw e;
        }
    };

    return (
        <AuthContext.Provider value={{ user, isLoading, login, setUser, updateUser, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
