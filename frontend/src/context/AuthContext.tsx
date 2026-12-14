import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getCurrentUser, login as loginRequest } from "../api/auth";
import type { AuthUserContract } from "../types/contracts";

interface AuthContextValue {
  user: AuthUserContract | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const [user, setUser] = useState<AuthUserContract | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("mtto_token");
    if (!token) {
      setLoading(false);
      return;
    }
    void getCurrentUser()
      .then(setUser)
      .catch(() => localStorage.removeItem("mtto_token"))
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    loading,
    login: async (email, password) => {
      const result = await loginRequest(email, password);
      localStorage.setItem("mtto_token", result.token);
      setUser(result.user);
    },
    logout: () => {
      localStorage.removeItem("mtto_token");
      setUser(null);
    }
  }), [loading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return context;
}
