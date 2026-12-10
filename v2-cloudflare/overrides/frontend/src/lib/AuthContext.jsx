import { createContext, useContext, useEffect, useMemo } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";

export const authQuery = queryOptions({
  queryKey: ["auth", "me"],
  queryFn: async () => {
    if (!base44.auth.hasToken()) return { user: null, error: null };
    try {
      return { user: await base44.auth.me(), error: null };
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        try { await base44.auth.logout(); } catch { /* The local token is cleared even if the server session has expired. */ }
        return { user: null, error: null };
      }
      throw error;
    }
  },
  staleTime: 60_000,
  retry: false,
});

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const { data, error, isPending } = useQuery(authQuery);

  // A data API 401 means this browser's session is no longer valid.
  // Clear cached user state so ProtectedLayout sends the user to /login.
  useEffect(() => {
    const handleSessionExpired = () => {
      queryClient.clear();
      queryClient.setQueryData(authQuery.queryKey, { user: null, error: null });
    };
    window.addEventListener("biz-snapshot:session-expired", handleSessionExpired);
    return () => window.removeEventListener("biz-snapshot:session-expired", handleSessionExpired);
  }, [queryClient]);

  const value = useMemo(() => ({
    user: data?.user ?? null,
    isAuthenticated: Boolean(data?.user),
    isLoadingAuth: isPending,
    authError: error ? { type: "unknown", message: error.message || "Failed to load session." } : data?.error ?? null,
    requestLoginCode: email => base44.auth.requestLoginCode(email),
    verifyLoginCode: async (email, code) => {
      const result = await base44.auth.verifyLoginCode(email, code);
      await queryClient.invalidateQueries();
      await queryClient.fetchQuery({ ...authQuery, staleTime: 0 });
      return result;
    },
    refresh: () => queryClient.fetchQuery({ ...authQuery, staleTime: 0 }),
    logout: async () => {
      try {
        await base44.auth.logout();
      } finally {
        queryClient.clear();
        queryClient.setQueryData(authQuery.queryKey, { user: null, error: null });
      }
    },
  }), [data, error, isPending, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within <AuthProvider>");
  return context;
}
