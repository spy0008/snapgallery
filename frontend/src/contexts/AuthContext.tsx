import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { getAuthenticatedUser } from "../features/auth/auth.api";
import type { AuthenticatedUser } from "../features/auth/auth.api";

interface AuthContextType {
  user: User | null;
  backendUser: AuthenticatedUser | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [backendUser, setBackendUser] = useState<AuthenticatedUser | null>(
    null,
  );
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let requestId = 0;

    async function verifySession(currentSession: Session | null) {
      const currentRequest = ++requestId;

      setSession(currentSession);
      setBackendUser(null);

      if (!currentSession) {
        setUser(null);
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const authenticatedUser = await getAuthenticatedUser();

        if (!mounted || currentRequest !== requestId) return;

        if (authenticatedUser.id !== currentSession.user.id) {
          throw new Error("Authenticated user mismatch");
        }

        setUser(currentSession.user);
        setBackendUser(authenticatedUser);
      } catch (error) {
        if (!mounted || currentRequest !== requestId) return;

        console.error("Backend authentication failed:", error);

        setUser(null);
        setBackendUser(null);
      } finally {
        if (mounted && currentRequest === requestId) {
          setLoading(false);
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      // Run after the Supabase auth callback completes.
      void Promise.resolve().then(() => verifySession(currentSession));
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;

      if (error) {
        console.error("Session error:", error.message);
        void verifySession(null);
        return;
      }

      void verifySession(data.session);
    });

    return () => {
      mounted = false;
      requestId++;
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      throw error;
    }

    setUser(null);
    setBackendUser(null);
    setSession(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        backendUser,
        session,
        loading,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
