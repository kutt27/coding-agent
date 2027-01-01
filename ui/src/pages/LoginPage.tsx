export function LoginPage() {
  return (
    <div className="login-page">
      <h1>Open SWE</h1>
      <p>Sign in with GitHub to open the dashboard.</p>
      <a className="button" href="/dashboard/api/auth/login">
        Sign in with GitHub
      </a>
    </div>
  );
}
