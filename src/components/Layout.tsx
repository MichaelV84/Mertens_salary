import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../services/auth-context";

type Theme = "light" | "dark";
const themeStorageKey = "mertens-theme";

function getInitialTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(themeStorageKey);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    // Storage can be unavailable (private mode); fall back to the system setting.
  }

  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function Layout() {
  const { isAdmin, user, signOut } = useAuth();
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(themeStorageKey, theme);
    } catch {
      // Not saved; the theme still applies for this visit.
    }
  }, [theme]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <span className="brand">מחשבון שכר</span>
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={theme === "dark" ? "מצב בהיר" : "מצב כהה"}
            onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
          >
            {theme === "dark" ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
              </svg>
            )}
          </button>
          <button type="button" className="ghost-button small" onClick={() => void signOut()} title={user?.email}>
            יציאה
          </button>
        </div>
      </header>
      <nav className="tabs">
        <NavLink to="/" end>
          חודש
        </NavLink>
        <NavLink to="/compare">השוואה</NavLink>
        <NavLink to="/settings">הגדרות</NavLink>
        {isAdmin ? <NavLink to="/admin">ניהול</NavLink> : null}
      </nav>
      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
