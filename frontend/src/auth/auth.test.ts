// Unit tests for AuthController state transitions (WO-010, AC-8).
import { describe, expect, test, vi } from "vitest";
import { AuthController, type AuthEnv, type AuthState } from "./auth";

function makeEnv(overrides: Partial<AuthEnv> = {}): AuthEnv {
  return {
    me: vi.fn().mockResolvedValue({ login: "user1", name: "User One", avatar_url: "" }),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeController(envOverrides: Partial<AuthEnv> = {}): {
  ctrl: AuthController;
  states: AuthState[];
  env: AuthEnv;
} {
  const states: AuthState[] = [];
  const env = makeEnv(envOverrides);
  const ctrl = new AuthController(env, (s) => states.push(s));
  return { ctrl, states, env };
}

describe("AuthController (AC-8)", () => {
  test("initialize with 200 → signed_in with user data", async () => {
    const { ctrl, states } = makeController({
      me: vi.fn().mockResolvedValue({ login: "alice", name: "Alice", avatar_url: "u" }),
    });
    await ctrl.initialize("/");
    expect(states).toHaveLength(1);
    expect(states[0]).toEqual({ status: "signed_in", user: { login: "alice", name: "Alice", avatar_url: "u" } });
  });

  test("initialize with error → signed_out with the given path (AC-8: 401 → login with PR link kept)", async () => {
    const { ctrl, states } = makeController({
      me: vi.fn().mockRejectedValue(new Error("401")),
    });
    await ctrl.initialize("/?pr=test");
    expect(states[0]).toEqual({ status: "signed_out", returnPath: "/?pr=test" });
  });

  test("signOut → signed_out at root", async () => {
    const { ctrl, states } = makeController();
    await ctrl.initialize("/");
    await ctrl.signOut();
    const last = states[states.length - 1];
    expect(last).toEqual({ status: "signed_out", returnPath: "/" });
  });

  test("signOut calls env.logout", async () => {
    const { ctrl, env } = makeController();
    await ctrl.initialize("/");
    await ctrl.signOut();
    expect(env.logout).toHaveBeenCalledOnce();
  });

  test("handleUnauthorized → signed_out with the given path", async () => {
    const { ctrl, states } = makeController();
    await ctrl.initialize("/");
    ctrl.handleUnauthorized("/?pr=abc&file=README.md");
    const last = states[states.length - 1];
    expect(last).toEqual({ status: "signed_out", returnPath: "/?pr=abc&file=README.md" });
  });

  test("handleUnauthorized while still loading is a no-op (AC-8: only transitions from signed_in)", () => {
    const { ctrl, states } = makeController();
    ctrl.handleUnauthorized("/noop");
    expect(states).toHaveLength(0);
  });

  test("handleUnauthorized while signed_out is a no-op", async () => {
    const { ctrl, states } = makeController({
      me: vi.fn().mockRejectedValue(new Error()),
    });
    await ctrl.initialize("/");
    const countBefore = states.length;
    ctrl.handleUnauthorized("/noop");
    expect(states).toHaveLength(countBefore);
  });
});
