"use strict";
/*
 * teacher.js — Teacher dashboard. Requires shared.js.
 * Students ARE the game's accounts (role "student"), so adding a student here
 * creates a login for the game, and students created in the game appear here.
 */
const DAY = 864e5;
const ACTS = [null, "Information Cards", "Name-to-Shape", "Shape-to-Shape", "Shape-and-Name"];
const ACTS_SHORT = [null, "Info Cards", "Name→Shape", "Shape→Shape", "Shape+Name"];
const SHAPE_NAMES = SM.SHAPE_NAMES;
const ACC = [
    ["speech", "Spoken instructions"],
    ["extraTime", "Extra time per question"],
    ["largerShapes", "Larger shapes on screen"],
    ["fewerChoices", "Fewer answer choices"],
    ["breaks", "Scheduled breaks"],
    ["visual", "Visual supports / hint cards"],
];
const COLORS = ["#367fe9", "#5bb97f", "#e59a1f", "#a07be0", "#e5648a", "#2fa8a0", "#e0704a"];

const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const blankIep = () => ({
    presentLevels: "",
    reviewDate: "",
    goals: [],
    notes: [],
    accommodations: { speech: false, extraTime: false, largerShapes: false, fewerChoices: false, breaks: false, visual: false },
});
const blankProfile = () => ({ age: "", grade: "", guardian: "", contact: "", iep: blankIep() });

/* ---------- data (re-read from shared storage on every render) ---------- */
let ACCTS = {},
    PROF = {},
    HIST = [];
function reload() {
    ACCTS = SM.accounts();
    PROF = SM.profiles();
    HIST = SM.history();
}
function saveProf() {
    if (!SM.saveProfiles(PROF)) toast("Could not save changes");
}
function mk(a) {
    if (!PROF[a.username]) PROF[a.username] = blankProfile();
    const p = PROF[a.username];
    if (!p.iep) p.iep = blankIep();
    if (!p.iep.accommodations) p.iep.accommodations = blankIep().accommodations;
    if (!p.iep.goals) p.iep.goals = [];
    if (!p.iep.notes) p.iep.notes = [];
    return { id: a.username, name: a.name || a.username, username: a.username, p, acc: a };
}
const studentList = () => Object.values(ACCTS).filter((a) => a.role === "student").map(mk);
const student = (id) => (ACCTS[id] && ACCTS[id].role === "student" ? mk(ACCTS[id]) : null);
const evOf = (id) => HIST.filter((e) => e.username === id).sort((a, b) => a.date - b.date);
const studentEvents = () => HIST.filter((e) => ACCTS[e.username] && ACCTS[e.username].role === "student");

const acc = (e) => (e.attempts ? e.correct / e.attempts : 0);
const avgAcc = (list) => (list.length ? list.reduce((t, e) => t + acc(e), 0) / list.length : null);
const pct = (v) => (v == null ? "—" : Math.round(v * 100) + "%");
const shortDate = (t) => new Date(t).toLocaleDateString("en", { month: "short", day: "numeric" });
function ago(t) {
    const m = Math.floor((Date.now() - t) / 6e4);
    if (m < 60) return Math.max(m, 1) + "m ago";
    if (m < 1440) return Math.floor(m / 60) + "h ago";
    const d = Math.floor(m / 1440);
    return d === 1 ? "yesterday" : d + " days ago";
}
function initials(n) {
    return n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
}
function avatar(s, big) {
    const c = COLORS[[...s.name].reduce((t, ch) => t + ch.charCodeAt(0), 0) % COLORS.length];
    return `<span class="avatar ${big ? "big" : ""}" style="background:${c}" aria-hidden="true">${esc(initials(s.name))}</span>`;
}
function doneActs(s) {
    const set = new Set((s.acc.progress && s.acc.progress.completed) || []);
    evOf(s.id).forEach((e) => set.add(e.activity));
    return set;
}
function needsAttention(s) {
    const ev = evOf(s.id);
    if (!ev.length) return "No activity yet";
    const days = Math.floor((Date.now() - ev[ev.length - 1].date) / DAY);
    if (days >= 7) return `No activity in ${days} days`;
    const a = avgAcc(ev.slice(-5));
    if (a < 0.6) return `Recent accuracy ${pct(a)}`;
    return null;
}
function toast(t) {
    const el = document.getElementById("toast");
    el.textContent = t;
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove("show"), 2000);
}

/* ---------- charts ---------- */
function gridAndAxis(W, H, L, R, T, B, maxVal, fmt) {
    const y = (v) => T + (H - T - B) * (1 - v / maxVal);
    const grid = [0, 0.25, 0.5, 0.75, 1]
        .map((f) => {
            const v = maxVal * f;
            return `<line class="gridline" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
        })
        .join("");
    return { y, grid };
}
function lineChart(pts, label) {
    const valid = pts.map((p, i) => ({ ...p, i })).filter((p) => p.value != null);
    if (!valid.length) return '<div class="empty">No activity recorded for this period yet.</div>';
    const W = 640, H = 230, L = 42, R = 16, T = 14, B = 32;
    const x = (i) => (pts.length > 1 ? L + ((W - L - R) * i) / (pts.length - 1) : L + (W - L - R) / 2);
    const { y, grid } = gridAndAxis(W, H, L, R, T, B, 1, (v) => Math.round(v * 100) + "%");
    const step = Math.ceil(pts.length / 8);
    const labels = pts.map((p, i) => (i % step === 0 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>` : "")).join("");
    const d = valid.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
    const dots = valid
        .map((p) => `<circle cx="${x(p.i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="5" fill="#fff" stroke="#367fe9" stroke-width="3"><title>${esc(p.label)}: ${pct(p.value)}</title></circle>`)
        .join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${labels}<path d="${d}" fill="none" stroke="#367fe9" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>${dots}</svg>`;
}
// Vertical bar chart. items: [{label, value}] ; kind "pct" (0-1) or "count".
function barChart(items, label, kind = "pct", color = "#367fe9") {
    const vals = items.map((i) => i.value).filter((v) => v != null);
    if (!vals.length || (kind === "count" && Math.max(...vals) === 0)) return '<div class="empty">Nothing to show for this period yet.</div>';
    const W = 640, H = 240, L = 42, R = 16, T = 14, B = 46;
    const maxVal = kind === "pct" ? 1 : Math.max(4, Math.ceil(Math.max(...vals) / 4) * 4);
    const fmt = kind === "pct" ? (v) => Math.round(v * 100) + "%" : (v) => Math.round(v);
    const { y, grid } = gridAndAxis(W, H, L, R, T, B, maxVal, fmt);
    const slot = (W - L - R) / items.length;
    const bw = Math.min(64, slot * 0.6);
    const bars = items
        .map((it, i) => {
            const cx = L + slot * i + slot / 2;
            const lab = esc(it.label.length > 11 ? it.label.slice(0, 10) + "…" : it.label);
            if (it.value == null) return `<text x="${cx}" y="${H - 22}" text-anchor="middle">${lab}</text><text x="${cx}" y="${y(0) - 6}" text-anchor="middle">—</text>`;
            const top = y(it.value);
            const val = kind === "pct" ? pct(it.value) : it.value;
            return `<rect x="${cx - bw / 2}" y="${top}" width="${bw}" height="${Math.max(0, y(0) - top)}" rx="6" fill="${color}"><title>${esc(it.label)}: ${val}</title></rect><text x="${cx}" y="${Math.max(T + 10, top - 6)}" text-anchor="middle">${val}</text><text x="${cx}" y="${H - 22}" text-anchor="middle">${lab}</text>`;
        })
        .join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${bars}</svg>`;
}
function bucketSeries(events, from, to, n) {
    const step = (to - from) / n,
        out = [];
    for (let i = 0; i < n; i++) {
        const s = from + i * step,
            e = s + step;
        const list = events.filter((ev) => ev.date >= s && (i === n - 1 ? ev.date <= e : ev.date < e));
        out.push({ label: shortDate(s), value: avgAcc(list), count: list.length });
    }
    return out;
}
function missesBars(events) {
    const misses = {};
    events.forEach((e) => Object.entries(e.misses || {}).forEach(([k, v]) => (misses[k] = (misses[k] || 0) + v)));
    const top = Object.entries(misses).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = top.length ? top[0][1] : 1;
    return top.length
        ? top.map(([k, v]) => `<div class="barrow"><div class="top"><span>${esc(k)}</span><span>${v} misses</span></div><div class="bar"><i style="width:${(v / max) * 100}%;background:#e5648a"></i></div></div>`).join("")
        : '<div class="empty">No missed shapes recorded yet.</div>';
}

/* ---------- navigation / state ---------- */
const state = { page: "home", studentId: null, tab: "info", search: "", sort: "name", adding: false, gStudent: "all", gRange: 30 };
function go(page) {
    state.page = page;
    render();
    window.scrollTo(0, 0);
}
function openStudent(id) {
    state.studentId = id;
    state.tab = "info";
    go("profile");
}
function setTab(t) {
    state.tab = t;
    render();
}
function logout() {
    SM.clearSession();
    location.href = "App1.html";
}
function render() {
    reload();
    const me = SM.currentAccount();
    document.getElementById("me").innerHTML =
        me && me.role === "teacher" ? `Signed in as ${esc(me.name)}<button onclick="logout()">Log out</button>` : "";
    document.querySelectorAll(".nav-btn").forEach((b) => {
        const on = b.dataset.page === (state.page === "profile" ? "students" : state.page);
        b.classList.toggle("active", on);
        on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
    });
    const m = document.getElementById("main");
    if (!me || me.role !== "teacher") {
        m.innerHTML = `<section class="card locked"><h1>Teacher login needed</h1><p class="muted">Log in with a teacher account in the game to open the dashboard.</p><a class="btn primary" href="index.html">Go to the game</a></section>`;
        return;
    }
    if (state.page === "profile" && !student(state.studentId)) state.page = "students";
    ({ home: renderHome, students: renderStudents, graphs: renderGraphs, profile: renderProfile })[state.page](m);
}
// Stay in sync when the game (another tab) changes accounts or progress.
window.addEventListener("storage", () => {
    const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
    render();
});

/* ---------- home ---------- */
function renderHome(m) {
    const now = Date.now(),
        S = studentList(),
        events = studentEvents();
    const avg = avgAcc(events.filter((e) => now - e.date < 30 * DAY));
    const week = events.filter((e) => now - e.date < 7 * DAY).length;
    const att = S.map((s) => ({ s, why: needsAttention(s) })).filter((x) => x.why);
    const stat = (ic, bg, val, label) => `<div class="card stat"><span class="ic" style="background:${bg}">${ic}</span><div><b>${val}</b><span>${label}</span></div></div>`;
    const completion = [1, 2, 3, 4]
        .map((n) => {
            const done = S.filter((s) => doneActs(s).has(n)).length;
            const p = S.length ? Math.round((done / S.length) * 100) : 0;
            return `<div class="barrow"><div class="top"><span>${n}. ${ACTS[n]}</span><span>${done}/${S.length}</span></div><div class="bar"><i style="width:${p}%"></i></div></div>`;
        })
        .join("");
    const recent = events
        .slice(-8)
        .reverse()
        .map((e) => {
            const s = student(e.username);
            if (!s) return "";
            const a = acc(e),
                cls = a >= 0.8 ? "good" : a >= 0.6 ? "warn" : "bad";
            return `<button class="row" data-id="${esc(s.id)}" onclick="openStudent(this.dataset.id)">${avatar(s)}<span class="grow"><b>${esc(s.name)}</b><small>${esc(ACTS[e.activity])} · ${ago(e.date)}</small></span><span class="chip ${cls}">${pct(a)}</span></button>`;
        })
        .join("");
    const attHtml = att.length
        ? att.map(({ s, why }) => `<button class="row" data-id="${esc(s.id)}" onclick="openStudent(this.dataset.id)">${avatar(s)}<span class="grow"><b>${esc(s.name)}</b><small>${esc(why)}</small></span><span class="chip bad">Check</span></button>`).join("")
        : '<div class="empty">🎉 Everyone is on track.</div>';
    m.innerHTML = `
   <h1>Good day, teacher!</h1>
   <p class="sub">Here is how your class is doing.</p>
   <div class="stats">
    ${stat("👩‍🎓", "#eaf3ff", S.length, "Students")}
    ${stat("🎯", "#dff5e8", pct(avg), "Avg accuracy (30 days)")}
    ${stat("✅", "#fff3cf", week, "Sessions this week")}
    ${stat("⚠️", "#fde8ea", att.length, "Need attention")}
   </div>
   <div class="cols">
    <section class="card"><h2>Class progress</h2><p class="muted" style="margin:0 0 6px">Average accuracy per week, last 8 weeks · <a href="#" onclick="go('graphs');return false">more graphs</a></p>${lineChart(bucketSeries(events, now - 56 * DAY, now, 8), "Class average accuracy per week")}</section>
    <section class="card"><h2>Needs attention</h2><p class="muted" style="margin:0">No activity for 7+ days, or low recent accuracy</p><div class="list">${attHtml}</div></section>
   </div>
   <div class="cols" style="grid-template-columns:1fr 1.6fr">
    <section class="card"><h2>Activity completion</h2><p class="muted" style="margin:0">Students who have finished each activity</p>${S.length ? completion : '<div class="empty">Add students to see this.</div>'}</section>
    <section class="card"><h2>Recent activity</h2><div class="list">${recent || '<div class="empty">No activity yet.</div>'}</div></section>
   </div>`;
}

/* ---------- graphs ---------- */
function renderGraphs(m) {
    const S = studentList();
    if (state.gStudent !== "all" && !student(state.gStudent)) state.gStudent = "all";
    const sel = state.gStudent,
        range = +state.gRange;
    const to = Date.now();
    let events = sel === "all" ? studentEvents() : evOf(sel);
    const from = range ? to - range * DAY : events.length ? Math.min(...events.map((e) => e.date)) : to - 30 * DAY;
    events = events.filter((e) => e.date >= from);
    const nb = range === 7 ? 7 : range === 30 ? 10 : range === 90 ? 9 : 10;
    const buckets = bucketSeries(events, from, to, nb);
    const byAct = [1, 2, 3, 4].map((n) => ({ label: ACTS_SHORT[n], value: avgAcc(events.filter((e) => e.activity === n)) }));
    const perStudent = S.map((s) => ({ label: s.name.split(" ")[0], value: avgAcc(events.filter((e) => e.username === s.id)) }));
    const activeCount = new Set(events.map((e) => e.username)).size;
    const stat = (ic, bg, val, label) => `<div class="card stat"><span class="ic" style="background:${bg}">${ic}</span><div><b>${val}</b><span>${label}</span></div></div>`;
    const who = sel === "all" ? "whole class" : esc(student(sel).name);
    m.innerHTML = `
   <h1>Graphs</h1><p class="sub">Charts built from the sessions students finish in the game.</p>
   <div class="filters no-print">
    <label>Student<select aria-label="Student" onchange="state.gStudent=this.value;render()">
      <option value="all" ${sel === "all" ? "selected" : ""}>Whole class</option>
      ${S.sort((a, b) => a.name.localeCompare(b.name)).map((s) => `<option value="${esc(s.id)}" ${sel === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
    </select></label>
    <label>Time range<select aria-label="Time range" onchange="state.gRange=this.value;render()">
      ${[[7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [0, "All time"]].map(([v, t]) => `<option value="${v}" ${range === v ? "selected" : ""}>${t}</option>`).join("")}
    </select></label>
    <button class="btn" onclick="window.print()">🖨 Print graphs</button>
   </div>
   <div class="stats" style="grid-template-columns:repeat(3,1fr)">
    ${stat("🕒", "#eaf3ff", events.length, "Sessions")}
    ${stat("🎯", "#dff5e8", pct(avgAcc(events)), "Average accuracy")}
    ${stat("👩‍🎓", "#fff3cf", activeCount, "Students active")}
   </div>
   <section class="card section"><h2>Accuracy over time</h2><p class="muted" style="margin:0 0 6px">Showing: ${who}</p>${lineChart(buckets, "Accuracy over time")}</section>
   <div class="cols" style="grid-template-columns:1fr 1fr">
    <section class="card"><h2>Accuracy by activity</h2><p class="muted" style="margin:0 0 6px">Average of finished sessions</p>${barChart(byAct, "Accuracy by activity", "pct")}</section>
    <section class="card"><h2>Sessions over time</h2><p class="muted" style="margin:0 0 6px">How often the game is played</p>${barChart(buckets.map((b) => ({ label: b.label, value: b.count })), "Sessions over time", "count", "#5bb97f")}</section>
   </div>
   <div class="cols" style="grid-template-columns:1.6fr 1fr">
    <section class="card"><h2>${sel === "all" ? "Accuracy by student" : "Compare with classmates"}</h2><p class="muted" style="margin:0 0 6px">Average accuracy in this time range</p>${barChart(perStudent, "Accuracy by student", "pct", "#a07be0")}</section>
    <section class="card"><h2>Shapes to practice</h2><p class="muted" style="margin:0">Most often missed (${who})</p>${missesBars(events)}</section>
   </div>`;
}

/* ---------- students list ---------- */
function listHTML() {
    const q = state.search.trim().toLowerCase();
    const L = studentList()
        .filter((s) => s.name.toLowerCase().includes(q) || s.username.includes(q))
        .map((s) => {
            const ev = evOf(s.id);
            return { s, avg: avgAcc(ev), last: ev.length ? ev[ev.length - 1].date : 0, done: doneActs(s).size, why: needsAttention(s) };
        });
    const sorts = {
        name: (a, b) => a.s.name.localeCompare(b.s.name),
        low: (a, b) => (a.avg ?? 2) - (b.avg ?? 2),
        recent: (a, b) => b.last - a.last,
        stale: (a, b) => a.last - b.last,
    };
    L.sort(sorts[state.sort]);
    if (!L.length) return '<div class="card empty">No students found. Use “+ Add student”, or students can create an account in the game.</div>';
    return `<div class="students">${L.map(({ s, avg, last, done, why }) => `<button class="card scard" data-id="${esc(s.id)}" onclick="openStudent(this.dataset.id)"><span class="head">${avatar(s)}<span><b style="font-size:18px">${esc(s.name)}</b><br><small class="muted">@${esc(s.username)} · ${esc(s.p.grade || "No grade")}${s.p.age ? " · age " + esc(s.p.age) : ""}</small></span></span><span class="meta"><span class="chip">Accuracy ${pct(avg)}</span><span class="chip">${done}/4 activities</span>${why ? `<span class="chip bad">${esc(why)}</span>` : '<span class="chip good">On track</span>'}</span><small class="muted">${last ? "Last active " + ago(last) : "Not started"}</small></button>`).join("")}</div>`;
}
function relist() {
    document.getElementById("list").innerHTML = listHTML();
}
function renderStudents(m) {
    m.innerHTML = `
   <h1>Students</h1><p class="sub">These are the same accounts students use to log in to the game.</p>
   <div class="toolbar">
    <input type="search" placeholder="Search students…" aria-label="Search students" value="${esc(state.search)}" oninput="state.search=this.value;relist()">
    <select aria-label="Sort students" onchange="state.sort=this.value;relist()">
     ${[["name", "Name A–Z"], ["low", "Lowest accuracy first"], ["recent", "Most recently active"], ["stale", "Least recently active"]].map(([v, t]) => `<option value="${v}" ${state.sort === v ? "selected" : ""}>${t}</option>`).join("")}
    </select>
    <button class="btn primary" onclick="state.adding=!state.adding;render()">${state.adding ? "Cancel" : "+ Add student"}</button>
   </div>
   ${state.adding ? `<form class="card section addform" onsubmit="addStudent(event)"><h2>New student account</h2><p class="muted" style="margin:0 0 14px">The student can log in to the game with this username and password.</p><div class="form"><label>Full name<input name="fullname" required></label><label>Username<input name="uname" autocomplete="off" required placeholder="e.g. ana.reyes"></label><label>Password<input name="pw" type="text" autocomplete="off" minlength="8" required placeholder="8+ characters"></label></div><div class="actions"><button class="btn primary">Create student</button></div></form>` : ""}
   <div id="list">${listHTML()}</div>`;
}
async function addStudent(e) {
    e.preventDefault();
    const f = e.target.elements;
    const r = await SM.createAccount({ name: f.fullname.value, username: f.uname.value, password: f.pw.value, role: "student" });
    if (!r.ok) return toast(r.error);
    state.adding = false;
    toast("Student added. They can log in to the game now.");
    openStudent(r.username);
}

/* ---------- student profile ---------- */
function renderProfile(m) {
    const s = student(state.studentId),
        ev = evOf(s.id),
        why = needsAttention(s);
    const tabs = [["info", "Personal info"], ["progress", "Progress"], ["iep", "IEP"]];
    m.innerHTML = `
   <button class="btn no-print" onclick="go('students')" style="margin-bottom:14px">← All students</button>
   <div class="profile-head">${avatar(s, true)}
    <div class="grow"><h1 id="pname">${esc(s.name)}</h1><p class="muted" style="margin:4px 0 0;font-weight:700">@${esc(s.username)} · ${esc(s.p.grade || "No grade")}${s.p.age ? " · age " + esc(s.p.age) : ""} · ${ev.length} sessions ${why ? `<span class="chip bad">${esc(why)}</span>` : ""}</p></div>
    <button class="btn no-print" onclick="state.gStudent=state.studentId;go('graphs')">📈 Graphs</button>
    <button class="btn no-print" onclick="window.print()">🖨 Print summary</button>
   </div>
   <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button class="tab ${state.tab === k ? "active" : ""}" role="tab" aria-selected="${state.tab === k}" onclick="setTab('${k}')">${t}</button>`).join("")}</div>
   ${{ info: tabInfo, progress: tabProgress, iep: tabIep }[state.tab](s, ev)}`;
}
function setField(k, v) {
    const id = state.studentId;
    if (k === "name") {
        v = v.trim();
        if (!v) {
            toast("Name can't be empty");
            return render();
        }
        SM.updateAccount(id, (a) => {
            a.name = v;
            if (a.progress) a.progress.name = v;
        });
        const el = document.getElementById("pname");
        if (el) el.textContent = v;
    } else {
        reload();
        mk(ACCTS[id]);
        PROF[id][k] = v;
        saveProf();
    }
    toast("Saved");
}
function deleteStudent() {
    const s = student(state.studentId);
    if (!confirm(`Delete ${s.name} and all their records? Their game login will stop working. This cannot be undone.`)) return;
    SM.deleteAccount(s.id);
    go("students");
}
async function resetPassword() {
    const s = student(state.studentId);
    const pw = prompt(`New password for ${s.name} (at least 8 characters)?`);
    if (pw == null) return;
    const r = await SM.setPassword(s.id, pw);
    toast(r.ok ? "Password updated" : r.error);
}
function tabInfo(s) {
    const f = (k, label, type = "text", extra = "") => {
        const val = k === "name" ? s.name : s.p[k];
        return `<label>${label}<input type="${type}" value="${esc(val)}" ${extra} onchange="setField('${k}',this.value)"></label>`;
    };
    return `<section class="card"><h2>Personal information</h2><p class="muted" style="margin:0 0 16px">Changes save automatically. Login username: <b>@${esc(s.username)}</b></p>
   <div class="form">
    ${f("name", "Full name")}
    ${f("age", "Age", "number", 'min="1" max="25"')}
    ${f("grade", "Grade / level")}
    ${f("guardian", "Parent / guardian")}
    ${f("contact", "Contact number or email")}
   </div>
   <div class="inline-actions no-print"><button class="btn" onclick="resetPassword()">Reset game password</button><button class="btn danger" onclick="deleteStudent()">Delete student</button></div>
  </section>`;
}
function tabProgress(s, ev) {
    const last = ev.length ? ev[ev.length - 1].date : 0;
    const sum = (ic, v, l) => `<div class="card stat"><span class="ic" style="background:#eaf3ff">${ic}</span><div><b>${v}</b><span>${l}</span></div></div>`;
    const trend = ev.slice(-15).map((e) => ({ label: shortDate(e.date), value: acc(e) }));
    const rows = [1, 2, 3, 4]
        .map((n) => {
            const e = ev.filter((x) => x.activity === n);
            return `<tr><td>${n}. ${ACTS[n]}</td><td>${e.length}</td><td>${pct(avgAcc(e))}</td><td>${e.length ? pct(Math.max(...e.map(acc))) : "—"}</td><td>${e.length ? pct(acc(e[e.length - 1])) : "—"}</td><td>${e.length ? shortDate(e[e.length - 1].date) : "—"}</td></tr>`;
        })
        .join("");
    return `
   <div class="stats">
    ${sum("🎯", pct(avgAcc(ev)), "Overall accuracy")}
    ${sum("🕒", ev.length, "Sessions")}
    ${sum("✅", doneActs(s).size + "/4", "Activities finished")}
    ${sum("📅", last ? ago(last) : "—", "Last active")}
   </div>
   <section class="card section"><h2>Accuracy trend</h2><p class="muted" style="margin:0 0 6px">Last 15 sessions</p>${lineChart(trend, "Accuracy per session")}</section>
   <div class="cols" style="grid-template-columns:1.6fr 1fr">
    <section class="card"><h2>By activity</h2><div class="table-wrap"><table class="table"><thead><tr><th>Activity</th><th>Sessions</th><th>Average</th><th>Best</th><th>Latest</th><th>Last played</th></tr></thead><tbody>${rows}</tbody></table></div></section>
    <section class="card"><h2>Shapes to practice</h2><p class="muted" style="margin:0">Most often missed</p>${missesBars(ev)}</section>
   </div>`;
}

/* ---------- IEP ---------- */
function curProfile() {
    const s = student(state.studentId);
    return s ? s.p : null;
}
function setIep(k, v) {
    curProfile().iep[k] = v;
    saveProf();
    toast("Saved");
    if (k === "reviewDate") {
        const el = document.getElementById("review-chip");
        if (el) el.innerHTML = reviewChip(v);
    }
}
function setAcc(k, v) {
    curProfile().iep.accommodations[k] = v;
    saveProf();
    toast("Saved");
}
function reviewChip(date) {
    if (!date) return "";
    const d = Math.ceil((new Date(date + "T00:00:00") - Date.now()) / DAY);
    if (d < 0) return `<span class="chip bad">Review ${-d} days overdue</span>`;
    if (d <= 14) return `<span class="chip warn">Review in ${d} days</span>`;
    return `<span class="chip good">Review in ${d} days</span>`;
}
function goalProgress(g, s) {
    const ev = evOf(s.id).filter((e) => e.activity === +g.activity).slice(-5),
        cur = avgAcc(ev);
    if (cur == null) return '<small class="muted">No sessions yet for this activity.</small>';
    const t = Math.min(100, +g.target || 80),
        p = Math.round(cur * 100);
    return `<div class="bar" style="margin-bottom:6px"><i style="width:${Math.min(100, p)}%"></i><b style="left:${t}%" title="Target ${t}%"></b></div><small class="muted">Current (last ${ev.length} sessions): <strong>${p}%</strong> · Target ${t}% ${p >= t ? '<span class="chip good">On target</span>' : ""}</small>`;
}
function goalHtml(g, s) {
    const st = [["notstarted", "Not started"], ["progress", "In progress"], ["met", "Met"]];
    return `<div class="goal" id="goal-${g.id}">
   <textarea rows="2" aria-label="Goal description" placeholder="Describe a measurable goal…" onchange="setGoal('${g.id}','text',this.value)">${esc(g.text)}</textarea>
   <div class="goal-meta">
    <label>Linked activity<select onchange="setGoal('${g.id}','activity',this.value)">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${+g.activity === n ? "selected" : ""}>${n}. ${ACTS[n]}</option>`).join("")}</select></label>
    <label>Target accuracy %<input type="number" min="1" max="100" value="${esc(g.target)}" onchange="setGoal('${g.id}','target',this.value)"></label>
    <label>Status<select onchange="setGoal('${g.id}','status',this.value)">${st.map(([v, t]) => `<option value="${v}" ${g.status === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
   </div>
   <div class="goal-foot"><div class="gp" id="gp-${g.id}">${goalProgress(g, s)}</div><button class="btn danger no-print" onclick="delGoal('${g.id}')">Remove</button></div>
  </div>`;
}
function setGoal(id, k, v) {
    const s = student(state.studentId),
        g = s.p.iep.goals.find((x) => x.id === id);
    if (!g) return;
    g[k] = v;
    saveProf();
    toast("Saved");
    if (k !== "text") {
        const el = document.getElementById("gp-" + id);
        if (el) el.innerHTML = goalProgress(g, s);
    }
}
function addGoal() {
    curProfile().iep.goals.push({ id: uid("g"), text: "", activity: 2, target: 80, status: "notstarted" });
    saveProf();
    render();
}
function delGoal(id) {
    const p = curProfile();
    p.iep.goals = p.iep.goals.filter((g) => g.id !== id);
    saveProf();
    render();
}
function addNote() {
    const el = document.getElementById("new-note"),
        text = el.value.trim();
    if (!text) return toast("Write a note first");
    curProfile().iep.notes.push({ id: uid("n"), date: Date.now(), text });
    saveProf();
    render();
}
function delNote(id) {
    const p = curProfile();
    p.iep.notes = p.iep.notes.filter((n) => n.id !== id);
    saveProf();
    render();
}
function tabIep(s) {
    const p = s.p.iep;
    const notes = [...p.notes]
        .sort((a, b) => b.date - a.date)
        .map((n) => `<div class="note"><div><small>${new Date(n.date).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" })}</small><p>${esc(n.text)}</p></div><button class="x no-print" aria-label="Delete note" onclick="delNote('${n.id}')">×</button></div>`)
        .join("");
    return `
   <section class="card section"><h2>Present levels &amp; review</h2>
    <div class="form" style="margin-top:12px">
     <label class="span2">Present levels of performance<textarea rows="3" placeholder="Describe how the student is doing right now…" onchange="setIep('presentLevels',this.value)">${esc(p.presentLevels)}</textarea></label>
     <label>Next IEP review date<input type="date" value="${esc(p.reviewDate)}" onchange="setIep('reviewDate',this.value)"></label>
     <div style="align-self:end;padding-bottom:10px" id="review-chip">${reviewChip(p.reviewDate)}</div>
    </div>
   </section>
   <section class="card section"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h2>Goals</h2><p class="muted" style="margin:0">Progress is calculated from the student's last 5 sessions in the linked activity.</p></div><button class="btn primary no-print" onclick="addGoal()">+ Add goal</button></div>
    ${p.goals.length ? p.goals.map((g) => goalHtml(g, s)).join("") : '<div class="empty">No goals yet.</div>'}
   </section>
   <section class="card section"><h2>Accommodations &amp; supports</h2>
    <div class="acc-grid">${ACC.map(([k, t]) => `<label><input type="checkbox" ${p.accommodations[k] ? "checked" : ""} onchange="setAcc('${k}',this.checked)">${t}</label>`).join("")}</div>
   </section>
   <section class="card section"><h2>Teacher notes &amp; observations</h2>
    <div class="no-print" style="margin-top:10px"><textarea id="new-note" rows="3" placeholder="Add a dated observation…"></textarea><div style="margin-top:10px"><button class="btn primary" onclick="addNote()">Add note</button></div></div>
    ${notes || '<div class="empty">No notes yet.</div>'}
   </section>
   <p class="muted no-print" style="font-weight:700">🔒 Prototype only: data is stored in this browser. Use fake or minimal data until a secure backend is added.</p>`;
}

/* ---------- data tools ---------- */
async function addDemo() {
    if (!confirm("Add 5 demo students with practice history? Their password is demo12345.")) return;
    let seed = 42;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const roster = [["Ana Reyes", "ana.demo", 6, "Kinder"], ["Miguel Santos", "miguel.demo", 7, "Grade 1"], ["Bea Lim", "bea.demo", 6, "Kinder"], ["Joaquin Cruz", "joaquin.demo", 8, "Grade 2"], ["Sofia Garcia", "sofia.demo", 7, "Grade 1"]];
    const now = Date.now();
    let added = 0;
    for (const [name, username, age, grade] of roster) {
        if (SM.accounts()[username]) continue;
        const skill = 0.45 + r() * 0.4,
            cap = 1 + Math.floor(r() * 4),
            events = [];
        for (let d = 42; d >= 0; d -= 1 + Math.floor(r() * 4)) {
            const act = 1 + Math.floor(r() * Math.min(cap, 1 + Math.floor((42 - d) / 10)));
            const attempts = act === 1 ? 3 : 12;
            const a = Math.min(1, Math.max(0.2, skill + ((42 - d) / 42) * 0.2 + (r() - 0.5) * 0.25));
            const correct = Math.round(a * attempts),
                errors = attempts - correct,
                misses = {};
            for (let k = 0; k < errors; k++) {
                const n = SHAPE_NAMES[Math.floor(r() * 3)];
                misses[n] = (misses[n] || 0) + 1;
            }
            events.push({ username, date: now - d * DAY - Math.floor(r() * 8) * 36e5, activity: act, correct, errors, attempts, misses });
        }
        const progress = SM.defaultProgress(name);
        progress.completed = [...new Set(events.map((e) => e.activity))].sort();
        const res = await SM.createAccount({ name, username, password: "demo12345", role: "student", progress });
        if (!res.ok) continue;
        const all = SM.history().concat(events).sort((x, y) => x.date - y.date);
        SM.saveHistory(all);
        reload();
        PROF[username] = { ...blankProfile(), age, grade };
        saveProf();
        added++;
    }
    toast(added ? `Added ${added} demo students` : "Demo students already exist");
    render();
}
function clearStudents() {
    const list = studentList();
    if (!list.length) return toast("There are no students to delete");
    if (!confirm(`Delete all ${list.length} students, their game logins and history? Teacher accounts are kept. This cannot be undone.`)) return;
    list.forEach((s) => SM.deleteAccount(s.id));
    go("home");
}

render();
