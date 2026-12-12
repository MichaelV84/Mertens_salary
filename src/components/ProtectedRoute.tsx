import type { PropsWithChildren } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../services/auth-context";

export function ProtectedRoute({ children }: PropsWithChildren) {
  const { user, profile, authFlow, loading, signOut } = useAuth();

  if (authFlow === "recovery") {
    return <Navigate to="/login" replace />;
  }

  if (loading) {
    return null;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (profile?.blocked) {
    return (
      <div className="auth-shell">
        <div className="card auth-card">
          <h1 className="auth-title">החשבון חסום</h1>
          <p className="muted">פנו למנהל המערכת.</p>
          <button type="button" onClick={() => void signOut()}>
            יציאה
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
