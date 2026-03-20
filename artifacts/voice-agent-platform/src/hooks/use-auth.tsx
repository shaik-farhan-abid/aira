import { createContext, useContext, ReactNode, useEffect } from "react";
import { useLocation } from "wouter";
import { useGetMe, useLogout, type User } from "@workspace/api-client-react";
import { toast } from "sonner";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [, setLocation] = useLocation();
  
  const { data: user, isLoading, error } = useGetMe({
    query: {
      retry: false,
      refetchOnWindowFocus: false,
    },
    request: { credentials: "include" }
  });

  const logoutMutation = useLogout({
    request: { credentials: "include" },
    mutation: {
      onSuccess: () => {
        window.location.href = "/login";
      },
      onError: () => {
        toast.error("Failed to logout");
      }
    }
  });

  const handleLogout = () => {
    logoutMutation.mutate({});
  };

  return (
    <AuthContext.Provider value={{ user: user ?? null, isLoading, logout: handleLogout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading && !user) {
      setLocation("/login");
    }
  }, [user, isLoading, setLocation]);

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-background">
        <div className="w-12 h-12 rounded-full border-4 border-primary/30 border-t-primary animate-spin mb-4" />
        <p className="text-muted-foreground font-medium animate-pulse">Authenticating...</p>
      </div>
    );
  }

  if (!user) return null;

  return <>{children}</>;
}
