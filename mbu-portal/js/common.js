/* =====================================================================
   common.js  -  Shared helpers used by all pages:
   theme, sidebar, localStorage, experiment lookup, copy, toast.
   Load order in every page: data.js -> common.js -> page script.
   ===================================================================== */

const STORE = { theme: "mbu-theme", subject: "mbu-selected-subject", sidebar: "mbu-sidebar-hidden" };

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

/* ---------------- URL safety --------------------------------------
   esc() protects the HTML attribute syntax but not the URL scheme, so a
   JavaScript URL imported through Edit Mode would otherwise run.  Every
   link/image in the page is normalised after render (and on mutation),
   which covers data-driven templates, imports and user content alike. */
const SAFE_SCHEMES = { "http": 1, "https": 1, "mailto": 1, "tel": 1, "blob": 1, "mbu-blob": 1 };

function safeUrl(value, attr) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return "";
  if (raw.charAt(0) === "#") return raw;
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(raw);
  if (!match) return raw; /* relative URL */
  const scheme = match[1].toLowerCase();
  if (SAFE_SCHEMES[scheme]) return raw;
  if (scheme === "about" && /^about:blank$/i.test(raw)) return raw;
  if (scheme === "data" && attr === "src" &&
      /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(raw)) {
    return raw;
  }
  return "";
}

function sanitizeUrlAttributes(root) {
  const scope = root || document;
  if (!scope.querySelectorAll) return;
  const selector = "a[href], area[href], img[src], iframe[src], source[src], video[src], audio[src], embed[src], track[src]";
  scope.querySelectorAll(selector).forEach((el) => {
    ["href", "src"].forEach((attr) => {
      if (!el.hasAttribute(attr)) return;
      const value = el.getAttribute(attr);
      if (!value || value === "#") return;
      if (safeUrl(value, attr)) return;
      el.removeAttribute(attr);
      el.setAttribute("data-unsafe-url", "1");
      if (el.tagName === "A" || el.tagName === "AREA") {
        el.setAttribute("aria-disabled", "true");
        el.setAttribute("title", "Blocked unsafe link");
      }
    });
  });
}

let sanitizeQueued = false;
function scheduleUrlSanitize() {
  if (sanitizeQueued) return;
  sanitizeQueued = true;
  const run = () => {
    sanitizeQueued = false;
    sanitizeUrlAttributes(document);
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
  else setTimeout(run, 0);
}

function initUrlSafety() {
  sanitizeUrlAttributes(document);
  if (typeof MutationObserver !== "function") return;
  new MutationObserver(scheduleUrlSanitize).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "src"]
  });
}

function storageGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch (e) { /* storage blocked */ }
}

function pad2(n) { return String(n).padStart(2, "0"); }
/* "6A" -> "06A" */
function subLabel(sub) { return sub.id.replace(/^\d+/, (d) => pad2(d)); }

/* ---------------- Subjects ----------------------------------------
   A subject owns its own modules, materials, experiments and
   sub-experiments.  The selection is shared across navigation through
   a ?subject=<id> query parameter and the "mbu-selected-subject"
   localStorage key, so a direct refresh always loads the right
   content.                                                          */
function getSubjects() {
  if (window.MBUData && typeof window.MBUData.getState === "function") {
    const stored = window.MBUData.getState().subjects;
    if (Array.isArray(stored) && stored.length) return stored;
  }
  if (typeof subjectConfigs !== "undefined" && Array.isArray(subjectConfigs) && subjectConfigs.length) {
    return subjectConfigs;
  }
  return [];
}

function getSubjectById(id) {
  if (!id) return undefined;
  return getSubjects().find((s) => s.id === id);
}

function getSubjectName(id) {
  const s = getSubjectById(id);
  return s ? s.name : "";
}

function setSelectedSubject(id) {
  if (id) storageSet(STORE.subject, id);
  if (typeof renderSidebarSubject === "function") renderSidebarSubject();
}

function subjectFromUrl() {
  try { return new URLSearchParams(window.location.search).get("subject"); }
  catch (e) { return null; }
}

/* The subject a page should show: a valid ?subject= wins, then the
   last stored choice, then the very first subject.  An unknown id is
   ignored so a deleted subject can never blank the page. */
function resolveSubjectId() {
  const list = getSubjects();
  if (!list.length) return "";
  const urlId = subjectFromUrl();
  if (urlId && getSubjectById(urlId)) { setSelectedSubject(urlId); return urlId; }
  const stored = storageGet(STORE.subject);
  if (stored && getSubjectById(stored)) return stored;
  return list[0].id;
}

/* The subject the user actually chose (?subject= or the stored pick),
   or "" when nobody has chosen one yet.  Unlike resolveSubjectId()
   this never falls back to the first subject - the Experiments page
   uses it to ask for a subject before listing anything. */
function getExplicitSubjectId() {
  const list = getSubjects();
  if (!list.length) return "";
  const urlId = subjectFromUrl();
  if (urlId && getSubjectById(urlId)) return urlId;
  const stored = storageGet(STORE.subject);
  if (stored && getSubjectById(stored)) return stored;
  return "";
}
function hasExplicitSubject() { return !!getExplicitSubjectId(); }

/* Adds ?subject=<id> to a page URL (the routing convention used by
   every link so subjects are never mixed). */
function withSubject(url, subjectId) {
  const sid = subjectId === undefined ? resolveSubjectId() : subjectId;
  if (!sid) return url;
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  const encoded = encodeURIComponent(sid);
  if (/[?&]subject=/.test(base)) {
    return base.replace(/([?&])subject=[^&]*/, "$1subject=" + encoded) + hash;
  }
  return base + (base.indexOf("?") >= 0 ? "&" : "?") + "subject=" + encoded + hash;
}

/* True when item belongs to subjectId ("" = no scoping / no subjects). */
function subjectMatch(item, subjectId) {
  if (!subjectId) return true;
  return Boolean(item) && item.subjectId === subjectId;
}

/* Experiments come from the editable store (MBUData, localStorage key
   "mbu-portal-data-v1") when it has been initialised, otherwise from the
   built-in data.js defaults.  Edit Mode edits show up automatically.
   Pass a subjectId (or rely on the selected subject) to scope the list. */
function getExperimentSource(subjectId) {
  const sid = subjectId === undefined ? resolveSubjectId() : subjectId;
  let all;
  if (window.MBUData && typeof window.MBUData.getState === "function") {
    const stored = window.MBUData.getState().experimentConfigs;
    all = Array.isArray(stored) ? stored.map(buildExperiment) : experiments;
  } else {
    all = experiments;
  }
  if (!sid) return all;
  return all.filter((e) => subjectMatch(e, sid));
}

function getAllExperiments(subjectId) {
  const sid = subjectId === undefined ? resolveSubjectId() : subjectId;
  return getExperimentSource(sid)
    .sort((a, b) => Number(a.id) - Number(b.id));
}

/* Accepts "06", "6" or 6.  Scoped to the subject when one is known,
   with a fallback to any subject so old links still resolve. */
function findExperiment(id, subjectId) {
  const n = Number(id);
  if (!id || Number.isNaN(n)) return undefined;
  const explicitSubject = subjectId !== undefined;
  const sid = subjectId === undefined ? resolveSubjectId() : subjectId;
  const hit = getAllExperiments(sid).find((e) => Number(e.id) === n);
  if (hit) return hit;
  if (sid && !explicitSubject) return getAllExperiments("").find((e) => Number(e.id) === n);
  return undefined;
}

/* ---------------- Modules (editable store aware) ---------------- */
function getModules(subjectId) {
  const sid = subjectId === undefined ? resolveSubjectId() : subjectId;
  let all;
  if (window.MBUData && typeof window.MBUData.getState === "function") {
    const stored = window.MBUData.getState().moduleConfigs;
    all = Array.isArray(stored) ? stored.map(buildModule) : modules;
  } else {
    all = modules;
  }
  if (!sid) return all;
  return all.filter((m) => subjectMatch(m, sid));
}

/* ---------------- Theme ---------------- */
function initTheme() {
  const btn = $("#themeToggle");
  const saved = storageGet(STORE.theme);
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  let theme = saved || (prefersDark ? "dark" : "light");

  const apply = (t) => {
    document.documentElement.setAttribute("data-theme", t);
    if (btn) {
      btn.textContent = t === "dark" ? "☀" : "☾";
      btn.setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
      btn.setAttribute("title", t === "dark" ? "Light mode" : "Dark mode");
    }
  };
  apply(theme);

  if (btn) {
    btn.addEventListener("click", () => {
      theme = theme === "dark" ? "light" : "dark";
      storageSet(STORE.theme, theme);
      apply(theme);
    });
  }
}

/* ---------------- Sidebar (hamburger on mobile) ---------------- */
function initSidebar() {
  const sidebar = $("#sidebar");
  const overlay = $("#overlay");
  const menuBtn = $("#menuBtn");
  if (!sidebar || !menuBtn) return;

  const setOpen = (open) => {
    sidebar.classList.toggle("open", open);
    overlay.classList.toggle("show", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.textContent = open ? "✕" : "☰";
  };

  menuBtn.addEventListener("click", () => setOpen(!sidebar.classList.contains("open")));
  overlay.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  $$("a", sidebar).forEach((a) => a.addEventListener("click", () => setOpen(false)));

  /* Hide/show sidebar option (desktop; on small screens the hamburger
     above already slides the sidebar in and out).  The preference is
     stored so the hidden state survives navigation and reloads; the
     inline head snippet in every page applies it before first paint. */
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "icon-btn sidebar-toggle";
  toggle.id = "sidebarToggle";
  toggle.innerHTML = '<span aria-hidden="true">⇤</span>';
  function syncSidebarToggle() {
    const hidden = document.documentElement.classList.contains("sidebar-hidden");
    toggle.setAttribute("aria-expanded", String(!hidden));
    toggle.setAttribute("aria-label", hidden ? "Show sidebar" : "Hide sidebar");
    toggle.title = hidden ? "Show sidebar" : "Hide sidebar";
    toggle.firstChild.textContent = hidden ? "⇥" : "⇤";
  }
  toggle.addEventListener("click", () => {
    const hidden = document.documentElement.classList.toggle("sidebar-hidden");
    storageSet(STORE.sidebar, hidden ? "1" : "0");
    syncSidebarToggle();
  });
  const themeBtn = $("#themeToggle");
  const actions = $(".topbar-actions");
  if (themeBtn && themeBtn.parentNode) themeBtn.parentNode.insertBefore(toggle, themeBtn);
  else if (actions) actions.appendChild(toggle);
  syncSidebarToggle();
}

/* ---------------- Active navigation state ---------------- */
function setActiveNav(id) {
  $$(".nav a").forEach((a) => {
    const active = a.dataset.navId === id;
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

/* Scroll-spy for the dashboard page */
function initScrollSpy(sectionIds) {
  const update = () => {
    let current = sectionIds[0];
    const line = window.scrollY + 140;
    sectionIds.forEach((sid) => {
      const el = document.getElementById(sid);
      if (el && el.offsetTop <= line) current = sid;
    });
    setActiveNav(current);
  };
  window.addEventListener("scroll", update, { passive: true });
  $$(".nav a").forEach((a) => a.addEventListener("click", () => setActiveNav(a.dataset.navId)));
  update();
  if (location.hash === "#profile") setActiveNav("profile");
}

/* ---------------- Page transitions (fade out, then navigate) ---------------- */
function initPageTransitions() {
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-nav]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    e.preventDefault();
    document.body.classList.add("leaving");
    setTimeout(() => { window.location.href = a.href; }, 180);
  });
  window.addEventListener("pageshow", () => document.body.classList.remove("leaving"));
}

/* ---------------- Toast ---------------- */
function showToast(message) {
  let toast = $("#toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

/* ---------------- Clipboard ---------------- */
function fallbackCopy(text) {
  return new Promise((resolve, reject) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove();
    ok ? resolve() : reject(new Error("copy failed"));
  });
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return fallbackCopy(text);
}

/* ---------------- Avatars (top bar + profile cards) ---------------- */
/* Shows the profile photo, falling back to the first letter of the
   name when no photo is configured or the image cannot be loaded.  */
function fillAvatar(host, name, photo) {
  if (!host) return;
  const letter = esc(String(name || "?").trim().charAt(0).toUpperCase() || "?");
  host.textContent = letter;
  if (!photo) return;
  const img = document.createElement("img");
  img.className = "profile-avatar";
  img.alt = "";
  img.src = photo;
  img.addEventListener("error", () => { host.textContent = letter; });
  host.textContent = "";
  host.appendChild(img);
}

/* Top-right avatar, present on every page -> opens profile.html */
function initTopAvatar() {
  const host = $("#topAvatar");
  if (!host) return;
  const stored = (window.MBUData && window.MBUData.getState) ? window.MBUData.getState().profile : null;
  const p = (stored && Object.keys(stored).length) ? stored
    : (typeof profile !== "undefined" && profile ? profile : {});
  fillAvatar(host, p.name, p.photo);
}

/* ---------------- Subject indicator + switcher (shared UI) ---------- */
function subjectIndicatorHtml(subjectId) {
  const sid = subjectId === undefined ? resolveSubjectId() : subjectId;
  const s = getSubjectById(sid);
  if (!s) return "";
  return '<span class="subject-indicator" title="Selected subject">' +
    '<span aria-hidden="true">◈</span> ' + esc(s.name) + "</span>";
}

/* Appends a compact subject selector to `host`.  When the site has more
   than one subject it renders a dropdown that navigates to `opts.href`
   (default: the current page) for the chosen subject; with a single
   subject it renders a plain indicator so nothing looks different. */
function mountSubjectSwitcher(host, opts) {
  if (!host) return;
  opts = opts || {};
  const list = getSubjects();
  if (!list.length) return;
  const current = resolveSubjectId();
  const cur = getSubjectById(current);

  const wrap = document.createElement("div");
  wrap.className = "subject-bar";

  const label = document.createElement("span");
  label.className = "subject-bar-label";
  label.innerHTML = '<span aria-hidden="true">◈</span> Subject';
  wrap.appendChild(label);

  if (list.length > 1) {
    const sel = document.createElement("select");
    sel.className = "subject-select";
    if (opts.id) sel.id = opts.id;
    sel.setAttribute("aria-label", "Selected subject");
    list.forEach((s) => {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = s.name;
      if (s.id === current) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener("change", () => {
      setSelectedSubject(sel.value);
      const base = opts.href || (window.location.pathname.split("/").pop() || "index.html");
      window.location.href = base + "?subject=" + encodeURIComponent(sel.value);
    });
    wrap.appendChild(sel);
  } else if (cur) {
    const span = document.createElement("span");
    span.className = "subject-current";
    span.textContent = cur.name;
    wrap.appendChild(span);
  }
  host.appendChild(wrap);
}

/* ---------------- Current subject shown in the sidebar --------------
   The selected subject gets its own block in the sidebar (like a
   separate page entry): its name plus direct links to that subject's
   Modules and Experiments, and a way to change the subject. */
let sidebarSubjectRendering = false;
function renderSidebarSubject() {
  if (sidebarSubjectRendering) return;
  const sidebar = $("#sidebar");
  if (!sidebar) return;
  sidebarSubjectRendering = true;
  try {
    const sid = resolveSubjectId();
    const s = sid ? getSubjectById(sid) : null;
    let block = document.getElementById("sidebarSubject");
    if (!s) { if (block) block.remove(); return; }
    if (!block) {
      block = document.createElement("div");
      block.className = "sidebar-subject";
      block.id = "sidebarSubject";
      /* Shown right after the Dashboard entry at the top of the nav. */
      const dash = sidebar.querySelector('a[data-nav-id="dashboard"]');
      if (dash && typeof dash.after === "function") dash.after(block);
      else {
        const foot = $(".sidebar-foot", sidebar);
        if (foot) sidebar.insertBefore(block, foot);
        else sidebar.appendChild(block);
      }
    }
    block.textContent = "";

    const label = document.createElement("span");
    label.className = "sidebar-subject-label";
    label.textContent = "Current subject";
    block.appendChild(label);

    const name = document.createElement("strong");
    name.className = "sidebar-subject-name";
    name.textContent = s.name;
    block.appendChild(name);

    const links = document.createElement("div");
    links.className = "sidebar-subject-links";
    [["❏ Modules", "modules.html"], ["🧪 Experiments", "experiments.html"]].forEach((pair) => {
      const a = document.createElement("a");
      a.href = withSubject(pair[1], sid);
      a.setAttribute("data-nav", "");
      a.textContent = pair[0];
      links.appendChild(a);
    });
    const change = document.createElement("a");
    change.href = "subjects.html";
    change.setAttribute("data-nav", "");
    change.className = "sidebar-subject-change";
    change.textContent = "Change subject →";
    links.appendChild(change);
    block.appendChild(links);
  } finally {
    sidebarSubjectRendering = false;
  }
}
window.renderSidebarSubject = renderSidebarSubject;

/* ---------------- Start-up for every page ---------------- */
function initCommon(activeNavId) {
  /* Any failed localStorage write in MBUData surfaces here, so a save
     that silently did not stick is never reported as successful. */
  window.addEventListener("mbu:storage-error", (event) => {
    const detail = (event && event.detail) || {};
    showToast(detail.message ||
      "Browser storage is full or blocked. Your last change was not saved.");
  });
  initTheme();
  renderSidebarSubject();
  initSidebar();
  initPageTransitions();
  initTopAvatar();
  initUrlSafety();
  if (activeNavId) setActiveNav(activeNavId);
}
