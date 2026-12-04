import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiClient, getAuthToken, setAuthToken } from '../api/client';
import type { NotificationItem, User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  login: (email: string, password: string) => Promise<User>;
  register: (
    email: string,
    fullName: string,
    password: string
  ) => Promise<User>;
  logout: () => void;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string | number) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const refreshNotifications = useCallback(async () => {
    if (!getAuthToken()) {
      setNotifications([]);
      return;
    }
    try {
      const items = await apiClient.getNotifications();
      setNotifications(items);
    } catch {
      // Ignore notification fetch failures when offline
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const token = getAuthToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const me = await apiClient.getMe();
        if (active) {
          setUser(me);
          await refreshNotifications();
        }
      } catch {
        setAuthToken(null);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [refreshNotifications]);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const res = await apiClient.login(email, password);
      setAuthToken(res.access_token);
      setUser(res.user);
      await refreshNotifications();
      return res.user;
    },
    [refreshNotifications]
  );

  const register = useCallback(
    async (
      email: string,
      fullName: string,
      password: string
    ): Promise<User> => {
      const res = await apiClient.register(email, fullName, password);
      setAuthToken(res.access_token);
      setUser(res.user);
      await refreshNotifications();
      return res.user;
    },
    [refreshNotifications]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
  }, []);

  const markNotificationRead = useCallback(async (id: string | number) => {
    try {
      await apiClient.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch {
      // Ignore
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        notifications,
        unreadCount,
        login,
        register,
        logout,
        refreshNotifications,
        markNotificationRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
