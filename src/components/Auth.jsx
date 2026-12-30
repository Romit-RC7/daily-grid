import React, { useState, useEffect } from "react";
import {
  TrendingUp,
  CheckCircle2,
  LockKeyhole,
  Eye,
  EyeOff,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";
import { Brand } from "./Brand.jsx";
import { googleErrors, post } from "../lib.js";
function MiniGrid() {
  return (
    <div className="mini-grid" aria-hidden="true">
      {Array.from({ length: 84 }, (_, i) => (
        <span
          key={i}
          className={
            (i % 13 < 7 && i % 5 !== 0) || i % 17 === 0 ? "filled" : ""
          }
        />
      ))}
    </div>
  );
}
function GoogleIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#4285f4"
        d="M43.6 24.5c0-1.5-.1-2.7-.4-4H24v7.6h11.2c-.5 2.5-2 4.5-4.2 6v5h6.8c4-3.7 5.8-8.7 5.8-14.6z"
      />
      <path
        fill="#34a853"
        d="M24 44c5.5 0 10.2-1.8 13.6-4.9l-6.8-5c-1.9 1.3-4.2 2-6.8 2-5.3 0-9.9-3.6-11.5-8.5H5.4v5.2C8.8 39.4 15.8 44 24 44z"
      />
      <path
        fill="#fbbc05"
        d="M12.5 27.6c-.4-1.2-.6-2.4-.6-3.6s.2-2.4.6-3.6v-5.2H5.4a20 20 0 000 17.6l7.1-5.2z"
      />
      <path
        fill="#ea4335"
        d="M24 11.9c3 0 5.6 1 7.7 3l5.8-5.8C34.2 6 29.5 4 24 4 15.8 4 8.8 8.6 5.4 15.2l7.1 5.2c1.6-4.9 6.2-8.5 11.5-8.5z"
      />
    </svg>
  );
}
export function Auth({ googleEnabled, onLogin }) {
  const [register, setRegister] = useState(false),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(
      () =>
        googleErrors[new URLSearchParams(location.search).get("authError")] ||
        "",
    );
  useEffect(() => {
    if (location.search) history.replaceState({}, "", location.pathname);
  }, []);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await post("/auth/" + (register ? "register" : "login"), {
        name,
        email,
        password,
      });
      onLogin(r.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout">
      <section className="auth-hero">
        <Brand />
        <div className="auth-art">
          <div className="eyebrow">MAKE EVERY DAY COUNT</div>
          <h1>
            Small steps.
            <br />
            Big progress<span>.</span>
          </h1>
          <p>Build consistency, one checkmark at a time.</p>
          <div className="auth-preview">
            <div className="preview-top">
              <span>January 2027</span>
              <span className="preview-chip">
                <TrendingUp size={14} /> Daily progress
              </span>
            </div>
            <MiniGrid />
            <div className="preview-bottom">
              <span>One day at a time</span>
              <span>
                <CheckCircle2 size={16} /> Stay consistent
              </span>
            </div>
          </div>
        </div>
        <div className="hero-footer">
          Your habits. Your progress. Your year.
        </div>
      </section>
      <section className="auth-panel">
        <div className="mobile-brand">
          <Brand />
        </div>
        <div className="auth-content">
          <div className="auth-icon">
            <LockKeyhole size={24} />
          </div>
          <h2>{register ? "Create your account" : "Welcome back"}</h2>
          <p>
            {register
              ? "Start your personal daily tracker."
              : "Sign in to pick up where you left off."}
          </p>
          <button
            type="button"
            className="google-button"
            disabled={!googleEnabled}
            onClick={() => location.assign("/api/auth/google")}
          >
            <GoogleIcon /> Continue with Google
          </button>
          {!googleEnabled && (
            <p className="google-note">
              Google sign-in is available after OAuth configuration.
            </p>
          )}
          <div className="or">
            <span />
            or continue with email
            <span />
          </div>
          <form onSubmit={submit} className="auth-form">
            {register && (
              <label>
                Full name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Romit Chaudhuri"
                  autoComplete="name"
                  maxLength={100}
                  required
                />
              </label>
            )}
            <label>
              Email address
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </label>
            <label>
              Password
              <div className="password-field">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type={show ? "text" : "password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  minLength={register ? 10 : undefined}
                  maxLength={128}
                  placeholder={
                    register ? "At least 10 characters" : "Your password"
                  }
                  required
                />
                <button
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {error && (
              <div className="error" role="alert">
                <AlertCircle size={16} />
                {error}
              </div>
            )}
            <button className="primary auth-submit" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : null}
              {register ? "Create account" : "Sign in"}
            </button>
          </form>
          <div className="auth-switch">
            {register ? "Already have an account?" : "New to Daily Grid?"}{" "}
            <button
              onClick={() => {
                setRegister(!register);
                setError("");
              }}
            >
              {register ? "Sign in" : "Create account"}
            </button>
          </div>
        </div>
        <div className="auth-foot">
          Secure account · Personal progress · No shared tracker
        </div>
      </section>
    </div>
  );
}
