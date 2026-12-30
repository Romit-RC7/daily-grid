import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  LayoutGrid,
  ChartNoAxesColumnIncreasing,
  LogOut,
  Download,
  Edit3,
  Trash2,
  X,
  Flame,
  Target,
  CheckCircle2,
  TrendingUp,
  Menu,
  ArrowUpRight,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";
import { Brand } from "./Brand.jsx";
import { TaskModal } from "./TaskModal.jsx";
import {
  MONTHS,
  pad,
  dateKey,
  daysIn,
  defaultYear,
  defaultMonth,
  dateToday,
  pct,
  api,
  post,
} from "../lib.js";
function Metric({ icon: Icon, label, value, detail, accent }) {
  return (
    <div className="metric">
      <div className={`metric-icon ${accent}`}>
        <Icon size={19} />
      </div>
      <div>
        <div className="metric-label">{label}</div>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}
export function Tracker({ user, onLogout }) {
  const [year, setYear] = useState(defaultYear),
    [month, setMonth] = useState(defaultMonth),
    [view, setView] = useState("month"),
    [habits, setHabits] = useState([]),
    [marks, setMarks] = useState(new Set()),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [query, setQuery] = useState(""),
    [modal, setModal] = useState(null),
    [menu, setMenu] = useState(null),
    [deleteTask, setDeleteTask] = useState(null),
    [pending, setPending] = useState(new Set()),
    [sidebar, setSidebar] = useState(false),
    [toast, setToast] = useState("");
  const tableRef = useRef();
  const notify = (msg) => setToast(msg);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  async function reload() {
    setLoading(true);
    setError("");
    try {
      const r = await api("/tracker");
      setHabits(r.habits);
      setMarks(new Set(r.completions.map((x) => x.habit_id + "|" + x.day)));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    reload();
  }, []);
  const count = daysIn(year, month),
    dates = Array.from({ length: count }, (_, i) => i + 1),
    prefix = `${year}-${pad(month + 1)}-`;
  const filtered = habits.filter((h) =>
    `${h.name} ${h.category}`.toLowerCase().includes(query.toLowerCase()),
  );
  const rowCount = (h) =>
    dates.reduce(
      (n, d) => n + Number(marks.has(h.id + "|" + dateKey(year, month, d))),
      0,
    );
  const daily = dates.map((d) =>
    habits.reduce(
      (n, h) => n + Number(marks.has(h.id + "|" + dateKey(year, month, d))),
      0,
    ),
  );
  const total = daily.reduce((a, b) => a + b, 0),
    possible = habits.length * count,
    completion = pct(total, possible),
    perfect = habits.length
      ? daily.filter((n) => n === habits.length).length
      : 0;
  const best = useMemo(() => {
    let max = 0,
      run = 0;
    for (const n of daily) {
      run = n > 0 ? run + 1 : 0;
      max = Math.max(max, run);
    }
    return max;
  }, [daily.join(",")]);
  async function toggle(h, d) {
    const day = dateKey(year, month, d),
      k = h.id + "|" + day;
    if (pending.has(k)) return;
    const done = !marks.has(k);
    setPending((s) => new Set(s).add(k));
    setError("");
    try {
      await post(`/habits/${h.id}/completion`, { day, done }, "PUT");
      setMarks((s) => {
        const result = new Set(s);
        done ? result.add(k) : result.delete(k);
        return result;
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setPending((s) => {
        const r = new Set(s);
        r.delete(k);
        return r;
      });
    }
  }
  async function saveTask(fields) {
    const existing = modal?.task;
    const r = await post(
      existing ? `/habits/${existing.id}` : "/habits",
      fields,
      existing ? "PATCH" : "POST",
    );
    setHabits((s) =>
      existing
        ? s.map((h) => (h.id === existing.id ? r.habit : h))
        : [...s, r.habit],
    );
    notify(existing ? "Task updated" : "Task added to all months");
  }
  async function remove() {
    try {
      await api(`/habits/${deleteTask.id}`, { method: "DELETE" });
      setHabits((s) => s.filter((h) => h.id !== deleteTask.id));
      setMarks(
        (s) =>
          new Set([...s].filter((x) => !x.startsWith(deleteTask.id + "|"))),
      );
      setDeleteTask(null);
      notify("Task deleted");
    } catch (e) {
      setError(e.message);
      setDeleteTask(null);
    }
  }
  function selectMonth(m) {
    setMonth(m);
    setView("month");
    setSidebar(false);
    setMenu(null);
  }
  function goMonth(delta) {
    let next = month + delta;
    if (next < 0) {
      if (year <= 2000) return;
      setYear(year - 1);
      next = 11;
    } else if (next > 11) {
      if (year >= 2100) return;
      setYear(year + 1);
      next = 0;
    }
    selectMonth(next);
  }
  function exportCSV() {
    const safe = (s) =>
      '"' +
      String(s)
        .replace(/^[=+\-@\t\r]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const rows = [
      [
        "Task",
        "Category",
        ...dates.map((d) => dateKey(year, month, d)),
        "Completed",
        "Completion %",
      ],
      ...habits.map((h) => [
        h.name,
        h.category,
        ...dates.map((d) =>
          marks.has(h.id + "|" + dateKey(year, month, d)) ? "1" : "0",
        ),
        rowCount(h),
        pct(rowCount(h), count) + "%",
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob([rows.map((r) => r.map(safe).join(",")).join("\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `daily-grid-${year}-${pad(month + 1)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("CSV exported");
  }
  async function logout() {
    try {
      await post("/auth/logout", {});
      onLogout();
    } catch (e) {
      setError(e.message);
    }
  }
  const monthStats = MONTHS.map((m, i) => {
    const p = `${year}-${pad(i + 1)}-`;
    const n = [...marks].filter((k) => k.split("|")[1].startsWith(p)).length;
    return { m, n, percent: pct(n, habits.length * daysIn(year, i)) };
  });
  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebar ? "open" : ""}`}>
        <Brand />
        <div className="year-box">
          <span>TRACKING YEAR</span>
          <div>
            <button
              aria-label="Previous year"
              disabled={year <= 2000}
              onClick={() => setYear((y) => y - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <strong>{year}</strong>
            <button
              aria-label="Next year"
              disabled={year >= 2100}
              onClick={() => setYear((y) => y + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <button
          className={`nav-link ${view === "year" ? "active" : ""}`}
          onClick={() => {
            setView("year");
            setSidebar(false);
          }}
        >
          <ChartNoAxesColumnIncreasing size={19} /> Year overview
        </button>
        <div className="nav-label">MONTHLY SHEETS</div>
        <nav>
          {MONTHS.map((m, i) => (
            <button
              key={m}
              className={`nav-link ${view === "month" && month === i ? "active" : ""}`}
              onClick={() => selectMonth(i)}
            >
              <CalendarDays size={17} />
              {m}
              <span className="month-mini">
                {monthStats[i].percent > 0 ? monthStats[i].percent + "%" : ""}
              </span>
            </button>
          ))}
        </nav>
        <div className="profile">
          <div className="avatar">{user.name?.[0]?.toUpperCase() || "U"}</div>
          <div>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </div>
          <button
            aria-label="Log out"
            title="Log out"
            className="icon-button"
            onClick={logout}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      {sidebar && (
        <div className="sidebar-overlay" onClick={() => setSidebar(false)} />
      )}
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Open menu"
              onClick={() => setSidebar(true)}
            >
              <Menu size={22} />
            </button>
            <span>My tracker</span>
            <ChevronRight size={15} />
            <strong>
              {view === "month"
                ? `${MONTHS[month]} ${year}`
                : `${year} overview`}
            </strong>
          </div>
          <span className="saved-status">
            <span /> Account sync
          </span>
          <button className="secondary compact" onClick={logout}>
            <LogOut size={16} />
            <span>Log out</span>
          </button>
        </header>
        <div className="workspace">
          <section className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="heading-dot" /> YOUR PERSONAL TRACKER
              </div>
              <h1>
                {view === "month"
                  ? MONTHS[month] + " " + year
                  : year + " overview"}
              </h1>
              <p>
                {view === "month"
                  ? "Show up, check it off, and build your streak."
                  : "Your consistency across all twelve months."}
              </p>
            </div>
            <button
              className="primary"
              onClick={() => setModal({ task: null })}
            >
              <Plus size={20} /> New task
            </button>
          </section>
          {error && (
            <div className="error banner" role="alert">
              <AlertCircle size={18} />
              {error}
              <button
                onClick={() => setError("")}
                className="icon-button"
                aria-label="Dismiss"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {loading ? (
            <div className="empty loading">
              <LoaderCircle className="spin" size={26} /> Loading your tracker…
            </div>
          ) : view === "year" ? (
            <>
              <div className="metrics">
                <Metric
                  icon={CheckCircle2}
                  label="Yearly checkmarks"
                  value={monthStats.reduce((n, m) => n + m.n, 0)}
                  detail="Tasks completed"
                  accent="mint"
                />
                <Metric
                  icon={Target}
                  label="Yearly progress"
                  value={
                    pct(
                      monthStats.reduce((n, m) => n + m.n, 0),
                      habits.length * (daysIn(year, 1) === 29 ? 366 : 365),
                    ) + "%"
                  }
                  detail="Of all possible checkmarks"
                  accent="violet"
                />
                <Metric
                  icon={CalendarDays}
                  label="Active months"
                  value={monthStats.filter((x) => x.n > 0).length + " / 12"}
                  detail="With at least one checkmark"
                  accent="amber"
                />
                <Metric
                  icon={LayoutGrid}
                  label="Daily tasks"
                  value={habits.length}
                  detail="Recurring across every month"
                  accent="sky"
                />
              </div>
              <section className="year-grid">
                {monthStats.map((m, i) => (
                  <button
                    key={m.m}
                    className="year-card"
                    onClick={() => selectMonth(i)}
                  >
                    <div>
                      <h3>{m.m}</h3>
                      <ArrowUpRight size={18} />
                    </div>
                    <strong>{m.percent}%</strong>
                    <div className="progress-track">
                      <span style={{ width: m.percent + "%" }} />
                    </div>
                    <small>
                      {m.n} checkmarks · {daysIn(year, i)} days
                    </small>
                  </button>
                ))}
              </section>
            </>
          ) : (
            <>
              <div className="metrics">
                <Metric
                  icon={CheckCircle2}
                  label="Checkmarks"
                  value={total}
                  detail={`Of ${possible} possible`}
                  accent="mint"
                />
                <Metric
                  icon={Target}
                  label="Monthly completion"
                  value={completion + "%"}
                  detail="All tasks, all days"
                  accent="violet"
                />
                <Metric
                  icon={Flame}
                  label="Best active streak"
                  value={`${best} ${best === 1 ? "day" : "days"}`}
                  detail="At least one task daily"
                  accent="amber"
                />
                <Metric
                  icon={TrendingUp}
                  label="Perfect days"
                  value={`${perfect} / ${count}`}
                  detail="Every daily task done"
                  accent="sky"
                />
              </div>
              <section className="sheet-card">
                <div className="sheet-toolbar">
                  <div>
                    <h2>
                      <CalendarDays size={20} /> Daily habit sheet
                    </h2>
                    <p>
                      {habits.length} recurring tasks · {count} days
                    </p>
                  </div>
                  <div className="sheet-controls">
                    <button
                      className="icon-button nav-arrow"
                      aria-label="Previous month"
                      onClick={() => goMonth(-1)}
                    >
                      <ChevronLeft size={19} />
                    </button>
                    <button
                      className="icon-button nav-arrow"
                      aria-label="Next month"
                      onClick={() => goMonth(1)}
                    >
                      <ChevronRight size={19} />
                    </button>
                    <div className="search">
                      <Search size={16} />
                      <input
                        aria-label="Search tasks"
                        placeholder="Search tasks"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </div>
                    <button className="secondary" onClick={exportCSV}>
                      <Download size={16} />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>
                <div className="table-wrap" ref={tableRef}>
                  <table>
                    <thead>
                      <tr>
                        <th className="task-cell">Task name</th>
                        {dates.map((d) => {
                          const date = new Date(year, month, d),
                            weekend = [0, 6].includes(date.getDay()),
                            today = dateKey(year, month, d) === dateToday;
                          return (
                            <th
                              key={d}
                              className={`${weekend ? "weekend" : ""} ${today ? "today" : ""}`}
                            >
                              <small>
                                {
                                  ["S", "M", "T", "W", "T", "F", "S"][
                                    date.getDay()
                                  ]
                                }
                              </small>
                              <span>{d}</span>
                            </th>
                          );
                        })}
                        <th className="progress-cell">Progress</th>
                        <th className="action-cell" aria-label="Task actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((h) => {
                        const n = rowCount(h);
                        return (
                          <tr key={h.id}>
                            <th scope="row" className="task-cell">
                              <div className="task-name">
                                <span className={`task-dot ${h.color}`} />
                                <div>
                                  <strong>{h.name}</strong>
                                  <small>{h.category}</small>
                                </div>
                              </div>
                            </th>
                            {dates.map((d) => {
                              const k = h.id + "|" + dateKey(year, month, d),
                                checked = marks.has(k),
                                weekend = [0, 6].includes(
                                  new Date(year, month, d).getDay(),
                                );
                              return (
                                <td
                                  key={d}
                                  className={weekend ? "weekend" : ""}
                                >
                                  <button
                                    className={`check-cell ${checked ? "done" : ""} ${pending.has(k) ? "saving" : ""}`}
                                    aria-label={`${h.name}, ${MONTHS[month]} ${d}, ${checked ? "completed" : "not completed"}`}
                                    aria-pressed={checked}
                                    disabled={pending.has(k)}
                                    onClick={() => toggle(h, d)}
                                  >
                                    {checked ? (
                                      <Check size={14} strokeWidth={3} />
                                    ) : (
                                      <span />
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="progress-cell">
                              <div className="row-progress">
                                <span>
                                  {n}/{count}
                                </span>
                                <div className="tiny-track">
                                  <span
                                    style={{ width: pct(n, count) + "%" }}
                                  />
                                </div>
                                <b>{pct(n, count)}%</b>
                              </div>
                            </td>
                            <td className="action-cell">
                              <button
                                className="icon-button"
                                title="Edit task"
                                aria-label={`Edit ${h.name}`}
                                onClick={() => setModal({ task: h })}
                              >
                                <Edit3 size={15} />
                              </button>
                              <button
                                className="icon-button danger-text"
                                title="Delete task"
                                aria-label={`Delete ${h.name}`}
                                onClick={() => setDeleteTask(h)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {!filtered.length && (
                        <tr>
                          <td colSpan={count + 3} className="empty-table">
                            {query
                              ? "No matching tasks."
                              : "No tasks yet. Add your first task."}
                          </td>
                        </tr>
                      )}
                      <tr className="add-row">
                        <th className="task-cell">
                          <button onClick={() => setModal({ task: null })}>
                            <Plus size={18} /> Add another task
                          </button>
                        </th>
                        <td colSpan={count + 2} />
                      </tr>
                      <tr className="daily-total">
                        <th className="task-cell">Daily completed</th>
                        {daily.map((n, i) => (
                          <td
                            key={i}
                            className={
                              habits.length && n === habits.length
                                ? "perfect"
                                : ""
                            }
                          >
                            {n}
                          </td>
                        ))}
                        <td className="progress-cell">
                          <strong>{completion}%</strong>
                        </td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="sheet-footer">
                  <div>
                    <span className="legend-dot" /> Not completed{" "}
                    <span className="legend-check">
                      <Check size={11} strokeWidth={3} />
                    </span>{" "}
                    Completed
                  </div>
                  <span>Click a cell to toggle · Scroll for all dates</span>
                </div>
              </section>
              <section className="analysis-card">
                <div className="analysis-title">
                  <div>
                    <h2>Daily activity</h2>
                    <p>Checkmarks completed each day</p>
                  </div>
                  <div className="chart-key">
                    <span /> Completed tasks
                  </div>
                </div>
                <div className="chart">
                  <div className="chart-axis">
                    <span>{habits.length || 1}</span>
                    <span>0</span>
                  </div>
                  <div className="chart-bars">
                    {daily.map((n, i) => (
                      <div
                        className="chart-day"
                        key={i}
                        title={`${MONTHS[month]} ${i + 1}: ${n} of ${habits.length} completed`}
                      >
                        <div className="bar-track">
                          <div
                            style={{
                              height: habits.length
                                ? `${(n / habits.length) * 100}%`
                                : "0",
                            }}
                          />
                        </div>
                        <span>{i + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </>
          )}
          {toast && (
            <div className="toast" role="status">
              <CheckCircle2 size={19} />
              {toast}
            </div>
          )}
        </div>
      </main>
      {modal && (
        <TaskModal
          task={modal.task}
          onClose={() => setModal(null)}
          onSave={saveTask}
        />
      )}{" "}
      {deleteTask && (
        <div className="modal-backdrop">
          <section className="modal" role="alertdialog" aria-modal="true">
            <h2>Delete task?</h2>
            <p>
              “{deleteTask.name}” and all of its checkmarks across every month
              will be permanently deleted.
            </p>
            <div className="modal-actions">
              <button className="secondary" onClick={() => setDeleteTask(null)}>
                Cancel
              </button>
              <button className="danger" onClick={remove}>
                <Trash2 size={16} /> Delete task
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
