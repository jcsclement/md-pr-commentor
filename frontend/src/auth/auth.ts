import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";

export interface AuthUser {
  login: string;
  name: string;
  avatar_url: string;
}

export type AuthState =
  | { status: "loading" }
  | { status: "signed_in"; user: AuthUser }
  | { status: "signed_out"; returnPath: string };

/** Injectable environment for AuthController — replace in tests to avoid fetch. */
export interface AuthEnv {
  me(): Promise<AuthUser>;
  logout(): Promise<void>;
}

/** Manages auth state transitions; wired into React via useAuth(). */
export class AuthController {
  private _state: AuthState = { status: "loading" };
  private readonly _onChange: (state: AuthState) => void;
  private readonly _env: AuthEnv;

  constructor(env: AuthEnv, onChange: (state: AuthState) => void) {
    this._env = env;
    this._onChange = onChange;
  }

  get state(): AuthState {
    return this._state;
  }

  private _set(state: AuthState): void {
    this._state = state;
    this._onChange(state);
  }

  /** Call once on startup. Resolves to signed_in or signed_out. */
  async initialize(currentPath: string): Promise<void> {
    try {
      const user = await this._env.me();
      this._set({ status: "signed_in", user });
    } catch {
      this._set({ status: "signed_out", returnPath: currentPath });
    }
  }

  async signOut(): Promise<void> {
    await this._env.logout();
    this._set({ status: "signed_out", returnPath: "/" });
  }

  /** Call when any API request returns 401 to transition back to signed_out. */
  handleUnauthorized(path: string): void {
    if (this._state.status !== "signed_in") return;
    this._set({ status: "signed_out", returnPath: path });
  }
}

export interface AuthHandle {
  auth: AuthState;
  signOut: () => Promise<void>;
  handleUnauthorized: (path: string) => void;
}

export function useAuth(): AuthHandle {
  const [auth, setAuth] = useState<AuthState>({ status: "loading" });

  // useMemo + empty deps: create the controller once; setAuth is a stable useState setter.
  const controller = useMemo(() => new AuthController({ me: api.me, logout: api.logout }, setAuth), []);

  useEffect(() => {
    const path = window.location.pathname + window.location.search;
    void controller.initialize(path);
  }, [controller]);

  const signOut = useCallback(() => controller.signOut(), [controller]);
  const handleUnauthorized = useCallback((path: string) => controller.handleUnauthorized(path), [controller]);

  return { auth, signOut, handleUnauthorized };
}
