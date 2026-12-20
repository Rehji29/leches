"use strict";
/*
 * app.js — Shape Match game. Requires shared.js (loaded first in index.html).
 * Shapes: Triangle, Square, Rectangle only.
 */
const SHAPES = [
    { id: "triangle", name: "Triangle", desc: "A triangle has 3 sides and 3 corners.", color: "gold" },
    { id: "square", name: "Square", desc: "A square has 4 equal sides and 4 corners.", color: "blue" },
    {
        id: "rectangle",
        name: "Rectangle",
        desc: "A rectangle has 4 sides. Two are long and two are short.",
        color: "green",
    },
];
const ACTS = [
    { id: 1, title: "Information Cards", desc: "Meet the shapes and learn about them.", icon: "📚" },
    { id: 2, title: "Name-to-Shape", desc: "Hear or read a name. Find its shape.", icon: "🔊" },
    { id: 3, title: "Shape-to-Shape", desc: "Match shapes turned around or resized.", icon: "🔄" },
    { id: 4, title: "Shape-and-Name", desc: "Connect each shape to its written name.", icon: "🔤" },
];
const shapeColors = {
    gold: ["#ffc42e", "#d36b00"],
    blue: ["#58a9f2", "#1454b0"],
    green: ["#7dce98", "#188550"],
};
const CORNERS = { triangle: 3, square: 4, rectangle: 4 };
const SYMMETRY = { triangle: 120, square: 90, rectangle: 180 }; // degrees after which the shape looks the same
const QUESTIONS = 12;
const GUEST_STORE = "shape-match-v1";

/* ---------- helpers ---------- */
function h(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
const shapeById = (id) => SHAPES.find((s) => s.id === id);

/* ---------- progress: guest (this browser) or logged-in account ---------- */
let activeAccount = "";
function normalize(p, name) {
    const d = SM.defaultProgress(name);
    p = p && typeof p === "object" ? p : {};
    return {
        ...d,
        ...p,
        name: name || p.name || d.name,
        completed: Array.isArray(p.completed) ? p.completed : [],
        records: p.records && typeof p.records === "object" ? p.records : {},
        settings: { ...d.settings, ...(p.settings || {}) },
    };
}
function loadGuest() {
    try {
        return normalize(JSON.parse(localStorage.getItem(GUEST_STORE)), "Learner");
    } catch {
        return normalize(null, "Learner");
    }
}
function loadActive() {
    const acc = SM.currentAccount();
    if (acc) {
        activeAccount = acc.username;
        return normalize(acc.progress, acc.name);
    }
    activeAccount = "";
    return loadGuest();
}
let data = loadActive();

function save() {
    const snapshot = JSON.parse(JSON.stringify(data));
    if (activeAccount) {
        if (!SM.updateAccount(activeAccount, (a) => (a.progress = snapshot)))
            toast("This account was removed. Please log in again.");
    } else {
        try {
            localStorage.setItem(GUEST_STORE, JSON.stringify(snapshot));
        } catch {}
    }
}

const state = {
    page: "home",
    activity: 0,
    run: 0,
    question: 0,
    total: QUESTIONS,
    errors: 0,
    streak: 0,
    target: null,
    options: [],
    hint: false,
    answered: false,
    feedback: "",
    message: "",
    rot: 0,
    targetRot: 0,
    authMode: "login",
    // per-run counters (these are what the teacher dashboard receives)
    sCorrect: 0,
    sErrors: 0,
    sAttempts: 0,
    misses: {},
    reward: 0,
    // activity 1
    infoIndex: 0,
    infoOrder: null,
    infoOptions: null,
    infoSolved: false,
    infoFeedback: "",
    infoFeedbackClass: "",
    matchSolved: false,
    matchFeedback: "",
    matchFeedbackClass: "",
};

/* ---------- drawing the three shapes (SVG) ---------- */
const SHAPE_FILES = {
  triangle: "Icons/Triangle.svg",
  square: "Icons/Square.svg",
  rectangle: "Icons/Rectangle.svg",
};

function shape(s, angle = 0) {
  const style = angle ? ` style="transform:rotate(${angle}deg)"` : "";
  return `<img class="shape svg-shape ${s.id}" src="${SHAPE_FILES[s.id]}" width="180" height="158" alt="${s.name} shape"${style}>`;
}

/* ---------- shared UI pieces ---------- */
function coin() {
    return `<div class="pill coin-pill"><span class="coin-icon">🪙</span>${data.coins.toFixed(2)}</div>`;
}
function topbar(back, label) {
    return `<header class="topbar"><button class="pill back-btn" onclick="${back}">← <span>Back</span></button><div class="pill progress-pill">${label}<div class="dots">${[1, 2, 3, 4].map((n) => `<i class="dot ${n === state.activity ? "active" : ""}"></i>`).join("")}</div></div>${coin()}</header>`;
}
function render() {
    const a = document.getElementById("app");
    ({ home, activities, info, game, results, settings, login }[state.page] || home)(a);
}
function go(p) {
    state.page = p;
    render();
}
function toast(t) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = t;
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove("show"), 2400);
}
function showConnectionStatus() {
    const el = document.getElementById("connection-status");
    if (!el) return;
    const update = () => {
        el.textContent = navigator.onLine ? "" : "Offline: your progress is saved on this device.";
        el.classList.toggle("show", !navigator.onLine);
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
}

/* ---------- speech ---------- */
function speak(t) {
    if (!data.settings.speech) return;
    if ("speechSynthesis" in window) {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(t);
        u.rate = 0.85;
        speechSynthesis.speak(u);
    } else toast("Speech is not available in this browser.");
}
function speakShape(id) {
    const s = shapeById(id);
    if (s) speak(`${s.name}. ${s.desc}`);
}
function speakDesc(id) {
    const s = shapeById(id);
    if (s) speak(s.desc);
}
function repeatPrompt() {
    const s = state.target;
    if (!s) return;
    speak(
        state.activity === 2
            ? `Select the shape with the name ${s.name}`
            : state.activity === 3
              ? `Find the same shape`
              : `Match this shape to its name`
    );
}
function startListening() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
        toast("Voice answers are not available in this browser.");
        return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    rec.onstart = () => toast("Listening… say triangle, square, or rectangle.");
    rec.onerror = () => toast("I could not hear that. Please try again.");
    rec.onresult = (e) => {
        const heard = e.results[0][0].transcript.toLowerCase();
        const found = SHAPES.find((s) => heard.includes(s.name.toLowerCase()));
        if (found && state.page === "game") answer(found.id);
        else toast("Try saying triangle, square, or rectangle.");
    };
    rec.start();
}

/* ---------- screens ---------- */
function home(a) {
    const acc = SM.currentAccount();
    const authBtn = acc
        ? `<button class="btn btn-secondary" onclick="logout()">♟ &nbsp; Log out (${h(acc.name)})</button>`
        : `<button class="btn btn-secondary" onclick="go('login')">♟ &nbsp; Log In</button>`;
    a.innerHTML = `<section class="screen home-screen"><button class="home-gear" onclick="go('settings')" aria-label="Settings">⚙</button><div class="brand-mark"><div class="mascot tri">•ᴗ•</div><div class="mascot sq">•ᴗ•</div><div class="mascot rect">•ᴗ•</div></div><h1>Shape Match</h1><p class="tagline">Learn <span>•</span> Play <span>•</span> Grow</p><div class="home-actions"><button class="btn btn-primary" onclick="go('activities')">▶ &nbsp; Play</button>${authBtn}<button class="btn btn-secondary" onclick="go('settings')">⚙ &nbsp; Settings</button></div></section>`;
}

function activities(a) {
    const acc = SM.currentAccount();
    const teacher = !!acc && acc.role === "teacher";
    a.innerHTML = `<section class="screen activity-screen">${topbar("go('home')", "Choose an activity")}<div class="summary-strip panel"><strong>🌟 ${h(data.name)}, you're doing great!</strong><span>Completed ${data.completed.length} of 4</span></div><div class="activity-grid">${ACTS.map((x) => {
        const unlocked = x.id === 1 || data.completed.includes(x.id - 1);
        return `<button class="activity-card ${unlocked ? "" : "locked"}" ${unlocked ? `onclick="start(${x.id})"` : `onclick="toast('Finish the previous activity to unlock this one!')"`}><span class="icon">${x.icon}</span><span><h2>${x.id}. ${x.title}</h2><p>${x.desc}</p></span><span class="lock">${data.completed.includes(x.id) ? "✅" : unlocked ? "›" : "🔒"}</span></button>`;
    }).join("")}</div><div class="summary-strip panel"><strong>🪙 ${data.coins.toFixed(2)} coins</strong>${teacher ? `<button class="btn btn-secondary btn-sm" onclick="location.href='teacher.html'">Teacher dashboard ↗</button>` : ""}</div></section>`;
}

/* ----- Activity 1: Information cards (turn to match, then count corners) ----- */
function infoShape() {
    return (state.infoOrder && state.infoOrder[state.infoIndex]) || SHAPES[state.infoIndex];
}
function shapeChallenge(s) {
    return { prompt: "How many corners does this shape have?", correct: CORNERS[s.id], unit: "corners" };
}
function isAligned(s, angle) {
    const step = SYMMETRY[s.id];
    const a = ((angle % 360) + 360) % 360;
    return Math.min(a % step, step - (a % step)) < 0.01;
}
function randomMisalignedAngle(s) {
    const candidates = Array.from({ length: 23 }, (_, i) => (i + 1) * 15).filter((x) => !isAligned(s, x));
    return candidates[Math.floor(Math.random() * candidates.length)] || 15;
}
function prepareInfoChallenge() {
    const s = infoShape(),
        q = shapeChallenge(s),
        others = [3, 4, 5, 6].filter((n) => n !== q.correct);
    state.infoOptions = shuffle([q.correct, ...shuffle(others).slice(0, 2)]);
    state.infoSolved = false;
    state.infoFeedback = "";
    state.infoFeedbackClass = "";
    state.rot = randomMisalignedAngle(s);
    state.matchSolved = false;
    state.matchFeedback = "";
    state.matchFeedbackClass = "";
}
function info(a) {
    const i = state.infoIndex,
        s = infoShape(),
        q = shapeChallenge(s);
    if (!state.infoOptions) prepareInfoChallenge();
    a.innerHTML = `<section class="screen">${topbar("go('activities')", "Game 1 / 4")}<div class="game-area"><div class="info-layout"><article class="info-card panel"><div class="match-label">Example shape</div>${shape(s)}<h2>${s.name}</h2><p>${s.desc}</p><button class="btn btn-secondary btn-sm" onclick="speakShape('${s.id}')">🔊 Listen</button></article><article class="info-card panel"><div class="match-label">Turn yours to match</div><p>Turn the shape until it faces the same way as the example.</p><div class="rotation-tools"><button class="btn btn-secondary btn-sm" onclick="rotate(-15)">↶ Turn a little</button><button class="btn btn-secondary btn-sm" onclick="rotate(15)">Turn a little ↷</button></div><div class="shape-stage">${shape(s, state.rot)}</div><div class="feedback ${state.matchFeedbackClass}" role="status">${state.matchFeedback || "The shape starts in a different direction."}</div>${
        state.matchSolved
            ? `<section class="card-challenge"><h3>Quick challenge</h3><p>${q.prompt}</p><div class="challenge-options">${state.infoOptions.map((n) => `<button class="challenge-choice" ${state.infoSolved ? "disabled" : ""} onclick="answerInfoChallenge(${n})">${n} ${q.unit}</button>`).join("")}</div><div class="feedback ${state.infoFeedbackClass}" role="status">${state.infoFeedback || "Take your time. Count carefully!"}</div></section>`
            : `<button class="btn btn-primary" onclick="checkShapeMatch()">Check the match</button>`
    }</article></div><div class="feedback">Shape ${i + 1} of ${SHAPES.length}</div><button class="btn btn-primary" onclick="nextInfo()">${i === SHAPES.length - 1 ? "Finish cards" : "Next shape →"}</button></div></section>`;
}
function rotate(delta) {
    if (state.activity !== 1 || state.page !== "info") return;
    state.rot = (((state.rot + delta) % 360) + 360) % 360;
    state.matchSolved = isAligned(infoShape(), state.rot);
    state.matchFeedback = state.matchSolved
        ? "They match! Now answer the quick challenge."
        : "Keep turning until it lines up with the example.";
    state.matchFeedbackClass = state.matchSolved ? "good" : "";
    render();
}
function checkShapeMatch() {
    state.matchSolved = isAligned(infoShape(), state.rot);
    state.matchFeedback = state.matchSolved
        ? "They match! Now answer the quick challenge."
        : "Not yet. Turn the shape until it lines up with the example.";
    state.matchFeedbackClass = state.matchSolved ? "good" : "bad";
    if (state.matchSolved) speak("They match! Now try the quick challenge.");
    render();
}
function answerInfoChallenge(value) {
    if (state.infoSolved || !state.matchSolved) return;
    const s = infoShape(),
        q = shapeChallenge(s),
        correct = value === q.correct;
    recordAnswer(correct, s.name);
    if (correct) {
        state.infoSolved = true;
        state.infoFeedback = "You got it! Great looking! ⭐";
        state.infoFeedbackClass = "good";
        speak("You got it! Great looking!");
    } else {
        state.infoFeedback = `Good try! Count the ${q.unit} together and try again.`;
        state.infoFeedbackClass = "bad";
        speak("Good try. Count together and try again.");
    }
    render();
}
function nextInfo() {
    if (!state.matchSolved) return toast("Turn the shape until it matches the example.");
    if (!state.infoSolved) return toast("Try the quick challenge before moving on.");
    if (state.infoIndex < SHAPES.length - 1) {
        state.infoIndex++;
        prepareInfoChallenge();
        render();
    } else finish();
}

/* ----- Activities 2-4: questions ----- */
function newQuestion() {
    state.answered = false;
    state.feedback = "";
    state.message = "";
    state.target = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    state.options = shuffle(SHAPES);
    state.targetRot = state.activity === 3 && data.settings.autoRotate ? Math.floor(Math.random() * 8) * 45 : 0;
    render();
    if (data.settings.speech) repeatPrompt();
}
function game(a) {
    const act = state.activity,
        t = state.target;
    const prompt =
        act === 2
            ? "Select the shape with the name:"
            : act === 3
              ? "Find the same shape:"
              : "Match this shape to its name:";
    const stage =
        act === 3 || act === 4
            ? `<div class="shape-stage">${shape(t, act === 3 ? state.targetRot : 0)}</div>`
            : "";
    const options = state.options
        .map((s) =>
            act === 4
                ? `<button class="answer-card" onclick="answer('${s.id}')"><span class="answer-label">${s.name}</span></button>`
                : `<button class="answer-card" onclick="answer('${s.id}')">${shape(s)}</button>`
        )
        .join("");
    const mic = data.settings.voice
        ? `<button class="speaker" onclick="startListening()" aria-label="Answer with your voice">🎤</button>`
        : "";
    a.innerHTML = `<section class="screen">${topbar("go('activities')", `Game ${act} / 4`)}<div class="game-area"><div class="prompt panel"><button class="speaker" onclick="repeatPrompt()" aria-label="Repeat prompt">🔊</button>${mic}<div class="prompt-copy"><p>${prompt}</p><span class="prompt-name">${act === 2 ? t.name : ""}</span></div></div>${stage}<div class="answer-grid">${options}</div>${state.hint ? `<div class="hint-box">💡 ${t.name}: ${t.desc} Look at the sides and corners. <button class="btn btn-secondary btn-sm" onclick="speakDesc('${t.id}')">🔊 Listen</button></div>` : ""}<div class="feedback ${state.feedback}">${state.message || `Question ${state.question + 1} of ${state.total}`}</div><div class="footer-stat pill"><span class="error-mark">×</span> Errors: ${state.errors}</div></div></section>`;
}

// One place that updates the saved totals AND the counters for this run.
function recordAnswer(correct, shapeName) {
    const r = data.records[state.activity] || { correct: 0, errors: 0, attempts: 0 };
    r.attempts = (r.attempts || 0) + 1;
    state.sAttempts++;
    if (correct) {
        r.correct = (r.correct || 0) + 1;
        state.sCorrect++;
    } else {
        r.errors = (r.errors || 0) + 1;
        state.sErrors++;
        state.misses[shapeName] = (state.misses[shapeName] || 0) + 1;
    }
    data.records[state.activity] = r;
    save();
}

function answer(id) {
    if (state.answered || state.page !== "game") return;
    state.answered = true;
    const correct = id === state.target.id;
    recordAnswer(correct, state.target.name);
    if (correct) {
        state.streak = 0;
        state.message = "That’s right! ⭐";
        state.feedback = "good";
        speak("That’s right! Great job!");
    } else {
        state.errors++;
        state.streak++;
        state.message = "Good try! Let’s look again.";
        state.feedback = "bad";
        speak("Good try! Let’s look again.");
        if (state.streak >= 5) {
            state.hint = true;
            state.streak = 0;
        }
    }
    render();
    const run = state.run;
    if (state.hint) {
        setTimeout(() => {
            if (state.run !== run || state.page !== "game") return;
            state.hint = false;
            state.answered = false;
            state.message = "Try another one!";
            state.feedback = "";
            render();
        }, 2200);
        return;
    }
    setTimeout(
        () => {
            if (state.run !== run || state.page !== "game") return;
            state.question++;
            if (state.question >= state.total) finish();
            else newQuestion();
        },
        correct ? 900 : 1050
    );
}

function start(id) {
    state.run++;
    state.activity = id;
    state.question = 0;
    state.total = id === 1 ? SHAPES.length : QUESTIONS;
    state.errors = 0;
    state.streak = 0;
    state.hint = false;
    state.sCorrect = state.sErrors = state.sAttempts = 0;
    state.misses = {};
    state.infoIndex = 0;
    if (id === 1) {
        state.infoOrder = shuffle(SHAPES);
        prepareInfoChallenge();
        go("info");
        speak("Let’s learn about shapes!");
    } else {
        state.page = "game"; // set the page first; newQuestion() picks a target and then renders
        newQuestion();
    }
}

function finish() {
    const first = !data.completed.includes(state.activity);
    const r = data.records[state.activity] || { correct: 0, errors: 0, attempts: 0 };
    r.completed = true;
    r.accuracy = r.attempts ? Math.round((r.correct / r.attempts) * 100) : 100;
    data.records[state.activity] = r;
    if (first) {
        data.completed = [...data.completed, state.activity];
        data.coins = +(data.coins + 0.1).toFixed(2);
    }
    state.reward = first ? 0.1 : 0;
    save();
    logSession();
    go("results");
}

// Send this finished run to the teacher dashboard (students only).
function logSession() {
    const acc = SM.currentAccount();
    if (!acc || acc.role !== "student") return;
    SM.addSession({
        username: acc.username,
        date: Date.now(),
        activity: state.activity,
        correct: state.sCorrect,
        errors: state.sErrors,
        attempts: state.sAttempts,
        misses: { ...state.misses },
    });
}

function results(a) {
    a.innerHTML = `<section class="screen home-screen"><div class="panel" style="padding:34px;max-width:600px"><div style="font-size:56px">🎉</div><h1 style="font-size:42px">Amazing work!</h1><p class="tagline">You finished ${h(ACTS[state.activity - 1].title)}!</p><div class="summary-strip"><strong>✅ ${state.sCorrect} correct</strong><strong>❌ ${state.sErrors} errors</strong><strong>🪙 +${state.reward.toFixed(2)}</strong></div><button class="btn btn-primary" onclick="go('activities')">Continue →</button></div></section>`;
}

function settings(a) {
    a.innerHTML = `<section class="screen">${topbar("go('home')", "Settings")}<div class="settings-list"><h1>Make it yours</h1>${[
        ["speech", "Spoken instructions", "Read prompts aloud"],
        ["voice", "Voice answers", "Use your voice when supported"],
        ["autoRotate", "Rotating shapes", "Show shapes in different directions"],
    ]
        .map(
            ([k, t, d]) =>
                `<label class="setting-row"><span>${t}<small style="display:block;color:var(--muted);font-weight:600">${d}</small></span><input class="switch" type="checkbox" ${data.settings[k] ? "checked" : ""} onchange="toggleSetting('${k}',this.checked)"></label>`
        )
        .join("")}<button class="btn btn-secondary" onclick="go('home')">Done</button></div></section>`;
}
function toggleSetting(k, v) {
    data.settings[k] = v;
    save();
}

/* ---------- accounts ---------- */
function login(a) {
    const create = state.authMode === "create";
    a.innerHTML = `<section class="screen">${topbar("go('home')", create ? "Create account" : "Log in")}<form class="login-box panel" onsubmit="loginSubmit(event)"><h1>${create ? "Create your account" : "Welcome back!"}</h1><p class="subheading">${create ? "Save your shape learning progress on this device." : "Log in to continue your learning progress."}</p>${create ? `<input id="account-name" placeholder="Your name" required>` : ""}<input id="account-user" placeholder="Username" autocomplete="username" required>${create ? `<select id="role"><option value="student">Student</option><option value="teacher">Teacher</option></select>` : ""}<input id="account-password" placeholder="Password (8+ characters)" type="password" autocomplete="${create ? "new-password" : "current-password"}" minlength="8" required><button class="btn btn-primary">${create ? "Create account" : "Log in"}</button><button class="btn btn-secondary" type="button" onclick="toggleAuthMode()">${create ? "Back to log in" : "Create an account"}</button><small class="account-note"></small></form></section>`;
}
function toggleAuthMode() {
    state.authMode = state.authMode === "create" ? "login" : "create";
    render();
}
async function loginSubmit(e) {
    e.preventDefault();
    const username = SM.normUser(document.getElementById("account-user").value);
    const password = document.getElementById("account-password").value;
    try {
        if (state.authMode === "create") {
            const name = document.getElementById("account-name").value;
            const role = document.getElementById("role").value;
            const r = await SM.createAccount({ name, username, password, role });
            if (!r.ok) return toast(r.error);
            SM.setSession(r.username);
            data = loadActive();
            state.authMode = "login";
            if (role === "teacher") location.href = "teacher.html";
            else go("activities");
            return;
        }
        const profile = SM.accounts()[username];
        if (!profile || !(await SM.checkPassword(password, profile))) return toast("Username or password is incorrect.");
        SM.setSession(username);
        data = loadActive();
        if (profile.role === "teacher") location.href = "teacher.html";
        else go("activities");
    } catch {
        toast("Account storage is unavailable in this browser.");
    }
}
function logout() {
    SM.clearSession();
    data = loadActive();
    go("home");
    toast("Logged out");
}

showConnectionStatus();
render();
