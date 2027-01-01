import { useEffect, useState } from "react";
import { Outlet } from "@tanstack/react-router";
import type { SessionUser } from "@open-swe/shared";
import { fetchMe } from "./lib/api";
import { LoginPage } from "./pages/LoginPage";

type AuthState = "loading" | "anonymous" | "authenticated";

export function AppShell() {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((me) => {
        if (active) {
          setUser(me);
          setAuthState("authenticated");
        }
      })
      .catch(() => {
        if (active) {
          setAuthState("anonymous");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (authState === "loading") {
    return <p className="loading">Loading…</p>;
  }
  if (authState === "anonymous" || !user) {
    return <LoginPage />;
  }

  async function onLogout() {
    await fetch("/dashboard/api/auth/logout", { method: "POST", credentials: "include" });
    setUser(null);
    setAuthState("anonymous");
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Open SWE</span>
        <nav>
          <a href="/">Threads</a>
          <a href="/reviews">Reviews</a>
          <a href="/profile">Profile</a>
        </nav>
        <span className="user">
          {user.login}
          <button type="button" onClick={onLogout}>
            Sign out
          </button>
        </span>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
