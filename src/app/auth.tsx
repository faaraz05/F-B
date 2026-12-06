import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "../lib/supabase";

export const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

export type UserRole = "owner" | "accountant" | "sales";

export interface UserProfile {
  userId: string;
  employeeId: number | null;
  employeeName: string;
  role: UserRole;
  active: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: (notice?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isValidRole(value: string): value is UserRole {
  return value === "owner" || value === "accountant" || value === "sales";
}

async function fetchActiveProfile(): Promise<{
  profile: UserProfile | null;
  errorMessage: string | null;
}> {
  const { data, error } = await supabase.rpc("get_my_profile");
  if (error) {
    return {
      profile: null,
      errorMessage: "Unable to load your profile. Please try again.",
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || !isValidRole(row.role)) {
    return {
      profile: null,
      errorMessage: "No valid user profile found. Contact the owner.",
    };
  }

  if (!row.active) {
    return {
      profile: null,
      errorMessage: "Your account is inactive. Contact the owner.",
    };
  }

  return {
    profile: {
      userId: row.user_id,
      employeeId: row.employee_id ?? null,
      employeeName: row.employee_name ?? "Staff Member",
      role: row.role,
      active: row.active,
    },
    errorMessage: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const timeoutIdRef = useRef<number | null>(null);

  const clearInactivityTimer = useCallback(() => {
    if (timeoutIdRef.current !== null) {
      window.clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = null;
    }
  }, []);

  const signOut = useCallback(
    async (notice?: string) => {
      clearInactivityTimer();
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      if (notice) {
        setAuthNotice(notice);
      }
    },
    [clearInactivityTimer],
  );

  const syncSession = useCallback(
    async (nextSession: Session | null) => {
      if (!nextSession) {
        setSession(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      const { profile: loaded, errorMessage } = await fetchActiveProfile();
      if (!loaded) {
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
        setAuthNotice(errorMessage ?? "Access denied.");
        setLoading(false);
        return;
      }

      lastActivityRef.current = Date.now();
      setSession(nextSession);
      setProfile(loaded);
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        void syncSession(data.session);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        void syncSession(nextSession);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [syncSession]);

  useEffect(() => {
    if (!session || !profile) {
      clearInactivityTimer();
      return;
    }

    const scheduleCheck = () => {
      clearInactivityTimer();
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = Math.max(INACTIVITY_TIMEOUT_MS - elapsed, 0);
      timeoutIdRef.current = window.setTimeout(() => {
        if (Date.now() - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
          void signOut(
            "Signed out automatically after 30 minutes of inactivity.",
          );
        } else {
          scheduleCheck();
        }
      }, remaining);
    };

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 1000) {
        lastActivityRef.current = now;
        scheduleCheck();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
          void signOut(
            "Signed out automatically after 30 minutes of inactivity.",
          );
        } else {
          scheduleCheck();
        }
      }
    };

    lastActivityRef.current = Date.now();
    scheduleCheck();

    const events: (keyof WindowEventMap)[] = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
    ];
    for (const evt of events) {
      window.addEventListener(evt, handleActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInactivityTimer();
      for (const evt of events) {
        window.removeEventListener(evt, handleActivity);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session, profile, clearInactivityTimer, signOut]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setAuthNotice(null);
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.session) {
        return { error: error?.message ?? "Invalid email or password." };
      }

      const { profile: loaded, errorMessage } = await fetchActiveProfile();
      if (!loaded) {
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
        return { error: errorMessage ?? "Your account is not active." };
      }

      lastActivityRef.current = Date.now();
      setSession(data.session);
      setProfile(loaded);
      return { error: null };
    },
    [],
  );

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      authNotice,
      clearAuthNotice,
      signIn,
      signOut,
    }),
    [session, profile, loading, authNotice, clearAuthNotice, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
