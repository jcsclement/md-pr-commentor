// WO-010 AC-8: full-page login card shown when the user is signed out.

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: "You declined to authorize the app. Click Sign in to try again.",
  expired_state: "The sign-in session expired. Please try again.",
  invalid_request: "The sign-in request was invalid. Please try again.",
  github_unreachable: "GitHub is unreachable. Please try again later.",
  token_exchange_failed: "Could not exchange the GitHub authorization code. Please try again.",
};

/** Strip auth_error from a path so we don't redirect back to an error URL after sign-in. */
function cleanReturnPath(path: string): string {
  return path.replace(/([?&])auth_error=[^&]*/g, "$1").replace(/[?&]$/, "") || "/";
}

interface LoginScreenProps {
  returnPath: string;
}

export function LoginScreen({ returnPath }: LoginScreenProps) {
  const authError = new URLSearchParams(window.location.search).get("auth_error") ?? undefined;
  const signInUrl = `/api/auth/login?next=${encodeURIComponent(cleanReturnPath(returnPath))}`;
  const isNotConfigured = authError === "oauth_not_configured";

  return (
    <div className="login-screen" data-testid="login-screen">
      <div className="login-card">
        <h1 className="login-title">Markdown PR commenter</h1>
        <p className="login-desc">Review Markdown files in GitHub pull requests as a reader sees them.</p>
        {isNotConfigured ? (
          <p className="login-error" data-testid="login-error">
            GitHub OAuth is not configured on this server. Ask the administrator to set{" "}
            <code>GITHUB_OAUTH_CLIENT_ID</code> and <code>GITHUB_OAUTH_CLIENT_SECRET</code>.
          </p>
        ) : authError ? (
          <p className="login-error" data-testid="login-error">
            {AUTH_ERROR_MESSAGES[authError] ?? "Sign-in failed. Please try again."}
          </p>
        ) : null}
        <a href={signInUrl} className="btn-signin" data-testid="sign-in-link">
          Sign in with GitHub
        </a>
      </div>
    </div>
  );
}
