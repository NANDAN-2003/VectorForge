import React, { useEffect, useState } from 'react';
import { authApi, usersApi } from '../api/client';

export default function AuthModal({
  open,
  user,
  onClose,
  onAuthenticated,
  onLoggedOut,
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset' | 'account'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [auditEvents, setAuditEvents] = useState([]);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setInfo('');
    if (user) {
      setMode('account');
      setDisplayName(user.display_name || '');
      usersApi
        .getAuditEvents()
        .then((res) => setAuditEvents(res.events || []))
        .catch(() => setAuditEvents([]));
    } else if (mode === 'account') {
      setMode('login');
    }
  }, [open, user, mode]);

  if (!open) return null;

  const handleLoginOrRegister = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await authApi.register({ email, password, displayName })
          : await authApi.login({ email, password });
      setPassword('');
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await authApi.forgotPassword(email);
      setInfo(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await authApi.resetPassword({ token: resetToken, newPassword });
      setInfo(res.message);
      setResetToken('');
      setNewPassword('');
      setMode('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setInfo('Password updated and other sessions invalidated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await usersApi.updateProfile(displayName);
      onAuthenticated(res.user);
      setInfo('Profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vf-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <div className="vf-modal vf-modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="vf-modal-header">
          <div>
            <h2 id="auth-modal-title" className="vf-modal-title">
              {user ? 'Account Settings' : mode === 'register' ? 'Create VectorForge Account' : mode === 'forgot' ? 'Reset Password' : mode === 'reset' ? 'Enter Reset Token' : 'Sign In to VectorForge'}
            </h2>
            <p className="vf-modal-subtitle">
              {user ? user.email : 'Sync vector designs, version history, and security logs to PostgreSQL'}
            </p>
          </div>
          <button type="button" className="vf-btn vf-btn-ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {error && <div className="vf-alert is-error" role="alert">{error}</div>}
        {info && <div className="vf-alert is-info" role="status">{info}</div>}

        {!user && (mode === 'login' || mode === 'register') && (
          <form className="vf-auth-form" onSubmit={handleLoginOrRegister}>
            {mode === 'register' && (
              <label className="vf-field">
                <span>Display Name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                />
              </label>
            )}
            <label className="vf-field">
              <span>Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
              />
            </label>
            <label className="vf-field">
              <span>Password</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, letter + number"
              />
            </label>
            <button type="submit" className="vf-btn vf-btn-primary" disabled={busy}>
              {busy ? 'Please wait...' : mode === 'register' ? 'Create Account' : 'Sign In'}
            </button>

            <div className="vf-auth-links">
              <button
                type="button"
                className="vf-btn vf-btn-ghost vf-btn-xs"
                onClick={() => {
                  setError('');
                  setMode(mode === 'login' ? 'register' : 'login');
                }}
              >
                {mode === 'login' ? 'Need an account? Register' : 'Already have an account? Sign In'}
              </button>
              <button
                type="button"
                className="vf-btn vf-btn-ghost vf-btn-xs"
                onClick={() => {
                  setError('');
                  setMode('forgot');
                }}
              >
                Forgot password?
              </button>
            </div>
          </form>
        )}

        {!user && mode === 'forgot' && (
          <form className="vf-auth-form" onSubmit={handleForgot}>
            <label className="vf-field">
              <span>Account Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.com"
              />
            </label>
            <button type="submit" className="vf-btn vf-btn-primary" disabled={busy}>
              {busy ? 'Sending...' : 'Request Password Reset'}
            </button>
            <div className="vf-auth-links">
              <button type="button" className="vf-btn vf-btn-ghost vf-btn-xs" onClick={() => setMode('reset')}>
                Have a reset token?
              </button>
              <button type="button" className="vf-btn vf-btn-ghost vf-btn-xs" onClick={() => setMode('login')}>
                Back to Sign In
              </button>
            </div>
          </form>
        )}

        {!user && mode === 'reset' && (
          <form className="vf-auth-form" onSubmit={handleReset}>
            <label className="vf-field">
              <span>Reset Token</span>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
              />
            </label>
            <label className="vf-field">
              <span>New Password</span>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="vf-btn vf-btn-primary" disabled={busy}>
              Reset Password
            </button>
            <div className="vf-auth-links">
              <button type="button" className="vf-btn vf-btn-ghost vf-btn-xs" onClick={() => setMode('login')}>
                Back to Sign In
              </button>
            </div>
          </form>
        )}

        {user && (
          <div className="vf-account-sections">
            <form className="vf-auth-form" onSubmit={handleUpdateProfile}>
              <label className="vf-field">
                <span>Display Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </label>
              <button type="submit" className="vf-btn vf-btn-secondary vf-btn-xs" disabled={busy}>
                Save Name
              </button>
            </form>

            <hr className="vf-hr" />

            <form className="vf-auth-form" onSubmit={handleChangePassword}>
              <h3 className="vf-section-title">Change Password</h3>
              <label className="vf-field">
                <span>Current Password</span>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </label>
              <label className="vf-field">
                <span>New Password</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
              <button type="submit" className="vf-btn vf-btn-primary vf-btn-xs" disabled={busy}>
                Update Password
              </button>
            </form>

            <hr className="vf-hr" />

            <div className="vf-field-row">
              <button
                type="button"
                className="vf-btn vf-btn-secondary vf-btn-xs"
                onClick={async () => {
                  await authApi.logout();
                  onLoggedOut();
                }}
              >
                Sign Out
              </button>
              <button
                type="button"
                className="vf-btn vf-btn-danger vf-btn-xs"
                onClick={async () => {
                  await authApi.logoutAll();
                  onLoggedOut();
                }}
              >
                Sign Out All Sessions
              </button>
            </div>

            {auditEvents.length > 0 && (
              <div className="vf-audit-box">
                <h3 className="vf-section-title">Recent Security Activity</h3>
                <ul>
                  {auditEvents.slice(0, 8).map((ev) => (
                    <li key={ev.id}>
                      <span>{ev.event_type}</span>
                      <time>{new Date(ev.created_at).toLocaleString()}</time>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
