import React, { useState, useEffect, useRef } from "react";
import { X, Check, LoaderCircle, Plus } from "lucide-react";
import { COLORS, CATEGORIES } from "../lib.js";
export function TaskModal({ task, onClose, onSave }) {
  const [name, setName] = useState(task?.name || ""),
    [category, setCategory] = useState(task?.category || "Study"),
    [color, setColor] = useState(task?.color || "green"),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const ref = useRef();
  useEffect(() => {
    ref.current?.focus();
    const f = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);
  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await onSave({ name: name.trim(), category, color });
      onClose();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={task ? "Edit task" : "Add new task"}
      >
        <div className="modal-title">
          <div>
            <h2>{task ? "Edit task" : "New daily task"}</h2>
            <p>
              {task
                ? "Update your task details."
                : "Add a recurring task to your monthly sheet."}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={submit}>
          <label>
            Task name
            <input
              ref={ref}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              placeholder="e.g. DSA · 2 problems"
              required
            />
          </label>
          <label>
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {[...new Set([...CATEGORIES, category])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>Task color</label>
          <div className="color-options">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`color-choice ${c} ${c === color ? "chosen" : ""}`}
                aria-label={c}
                aria-pressed={c === color}
                onClick={() => setColor(c)}
              >
                {c === color && <Check size={16} />}
              </button>
            ))}
          </div>
          {err && (
            <div className="error" role="alert">
              {err}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Plus size={17} />
              )}{" "}
              {task ? "Save changes" : "Add to tracker"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
