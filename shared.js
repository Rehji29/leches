"use strict";
/*
 * shared.js — one data layer used by BOTH the game (index.html) and the
 * teacher dashboard (teacher.html). Because both pages read and write the
 * same localStorage keys, an account created in either place exists in both.
 */
const SM = (() => {
    const KEYS = {
        accounts: "shape-match-accounts-v1", // { username: {username,name,role,salt,verifier,progress} }
        session: "shape-match-session-v1", // username of the logged-in person
        history: "shape-match-history-v1", // [ {username,date,activity,correct,errors,attempts,misses} ]
        profiles: "shape-match-profiles-v1", // { username: {age,grade,guardian,contact,iep} } (teacher-only data)
    };
    const SHAPE_NAMES = ["Triangle", "Square", "Rectangle"];
    const MAX_HISTORY = 5000;

    const read = (key, fallback) => {
        try {
            const v = JSON.parse(localStorage.getItem(key));
            return v == null ? fallback : v;
        } catch {
            return fallback;
        }
    };
    const write = (key, value) => {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch {
            return false;
        }
    };

    const normUser = (u) => String(u || "").trim().toLowerCase();

    function accounts() {
        const a = read(KEYS.accounts, {});
        return a && typeof a === "object" && !Array.isArray(a) ? a : {};
    }
    const saveAccounts = (a) => write(KEYS.accounts, a);

    // Safe read-modify-write of one account (always re-reads storage first).
    function updateAccount(username, fn) {
        const all = accounts();
        if (!all[username]) return false;
        fn(all[username]);
        return saveAccounts(all);
    }

    function defaultProgress(name) {
        return {
            coins: 0,
            completed: [],
            records: {},
            settings: { speech: true, voice: false, autoRotate: true },
            name: name || "Learner",
        };
    }

    /* ---------- password hashing (PBKDF2) ---------- */
    const toHex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
    const fromHex = (hex) => new Uint8Array(hex.match(/.{2}/g).map((v) => parseInt(v, 16)));

    async function verifier(password, salt) {
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
            "deriveBits",
        ]);
        const bits = await crypto.subtle.deriveBits(
            { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
            key,
            256
        );
        return toHex(bits);
    }
    async function passwordRecord(password) {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        return { salt: toHex(salt), verifier: await verifier(password, salt) };
    }
    async function checkPassword(password, record) {
        if (!record || !record.salt || !record.verifier) return false;
        return (await verifier(password, fromHex(record.salt))) === record.verifier;
    }

    /* ---------- accounts ---------- */
    async function createAccount({ name, username, password, role = "student", progress }) {
        try {
            name = String(name || "").trim();
            username = normUser(username);
            if (!name) return { ok: false, error: "Please enter a name." };
            if (!/^[a-z0-9._-]{3,30}$/.test(username))
                return { ok: false, error: "Username must be 3-30 characters: letters, numbers, . _ -" };
            if (String(password || "").length < 8)
                return { ok: false, error: "Choose a password with at least 8 characters." };
            if (accounts()[username]) return { ok: false, error: "That username already has an account." };
            const record = await passwordRecord(password);
            const all = accounts(); // re-read: another tab may have changed things while hashing
            if (all[username]) return { ok: false, error: "That username already has an account." };
            all[username] = {
                username,
                name,
                role: role === "teacher" ? "teacher" : "student",
                ...record,
                progress: progress || defaultProgress(name),
            };
            if (!saveAccounts(all)) return { ok: false, error: "Could not save. Browser storage may be full or blocked." };
            return { ok: true, username };
        } catch {
            return { ok: false, error: "Account storage is unavailable in this browser." };
        }
    }

    async function setPassword(username, password) {
        try {
            if (String(password || "").length < 8) return { ok: false, error: "Use at least 8 characters." };
            const record = await passwordRecord(password);
            const ok = updateAccount(username, (a) => Object.assign(a, record));
            return ok ? { ok: true } : { ok: false, error: "Account not found." };
        } catch {
            return { ok: false, error: "Could not change the password." };
        }
    }

    function deleteAccount(username) {
        const all = accounts();
        delete all[username];
        saveAccounts(all);
        write(KEYS.history, history().filter((e) => e.username !== username));
        const p = profiles();
        delete p[username];
        write(KEYS.profiles, p);
        if (session() === username) clearSession();
    }

    /* ---------- session ---------- */
    const session = () => {
        try {
            return localStorage.getItem(KEYS.session) || "";
        } catch {
            return "";
        }
    };
    const setSession = (u) => {
        try {
            localStorage.setItem(KEYS.session, u);
        } catch {}
    };
    const clearSession = () => {
        try {
            localStorage.removeItem(KEYS.session);
        } catch {}
    };
    const currentAccount = () => {
        const u = session();
        return (u && accounts()[u]) || null;
    };

    /* ---------- play history (one entry per finished activity) ---------- */
    const history = () => {
        const h = read(KEYS.history, []);
        return Array.isArray(h) ? h : [];
    };
    function addSession(ev) {
        let h = history();
        h.push(ev);
        if (h.length > MAX_HISTORY) h = h.slice(-MAX_HISTORY);
        return write(KEYS.history, h);
    }
    const saveHistory = (h) => write(KEYS.history, h);

    /* ---------- teacher-only student profiles (age, IEP, ...) ---------- */
    const profiles = () => {
        const p = read(KEYS.profiles, {});
        return p && typeof p === "object" && !Array.isArray(p) ? p : {};
    };
    const saveProfiles = (p) => write(KEYS.profiles, p);

    return {
        KEYS,
        SHAPE_NAMES,
        normUser,
        accounts,
        saveAccounts,
        updateAccount,
        defaultProgress,
        createAccount,
        checkPassword,
        setPassword,
        deleteAccount,
        session,
        setSession,
        clearSession,
        currentAccount,
        history,
        addSession,
        saveHistory,
        profiles,
        saveProfiles,
    };
})();
