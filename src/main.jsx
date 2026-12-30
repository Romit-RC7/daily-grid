import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { LoaderCircle } from "lucide-react";
import { Brand } from "./components/Brand.jsx";
import { Auth } from "./components/Auth.jsx";
import { Tracker } from "./components/Tracker.jsx";
import { api } from "./lib.js";
import "./styles.css";
export function App() {
  const [session, setSession] = useState(null),
    [error, setError] = useState("");
  function load() {
    setError("");
    api("/session")
      .then(setSession)
      .catch((e) => setError(e.message));
  }
  useEffect(load, []);
  if (error)
    return (
      <div className="app-loading">
        <Brand />
        <p>{error}</p>
        <button className="primary" onClick={load}>
          Retry connection
        </button>
      </div>
    );
  if (!session)
    return (
      <div className="app-loading">
        <Brand />
        <LoaderCircle className="spin" size={30} />
      </div>
    );
  return session.user ? (
    <Tracker
      user={session.user}
      onLogout={() => setSession((s) => ({ ...s, user: null }))}
    />
  ) : (
    <Auth
      googleEnabled={session.googleEnabled}
      onLogin={(user) => setSession((s) => ({ ...s, user }))}
    />
  );
}
const rootElement = document.getElementById("root");
if (rootElement) createRoot(rootElement).render(<App />);
