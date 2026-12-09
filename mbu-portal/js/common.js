/* =====================================================================
   common.js  -  Shared helpers used by all pages:
   theme, top navigation, animations, localStorage, experiment lookup, copy, toast.
   Load order in every page: data.js -> common.js -> page script.
   ===================================================================== */

const STORE = { theme: "mbu-theme", subject: "mbu-selected-subject" };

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
  if (typeof renderTopSubject === "function") renderTopSubject();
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
      if (window.MBUIcons) btn.innerHTML = window.MBUIcons.svg(t === "dark" ? "sun" : "moon");
      else btn.textContent = "";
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

/* ---------------- Top navigation (hamburger dropdown on mobile) ---------------- */
function initTopNav() {
  const nav = $("#sidebar");
  const menuBtn = $("#menuBtn");
  if (!nav || !menuBtn) return;

  const setOpen = (open) => {
    nav.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    if (window.MBUIcons) menuBtn.innerHTML = window.MBUIcons.svg(open ? "x" : "menu");
    else menuBtn.textContent = "";
  };
  const isOpen = () => nav.classList.contains("open");

  menuBtn.addEventListener("click", () => setOpen(!isOpen()));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  $$("a", nav).forEach((a) => a.addEventListener("click", () => setOpen(false)));
  document.addEventListener("click", (e) => {
    if (isOpen() && !(e.target.closest && e.target.closest(".site-header"))) setOpen(false);
  });
  if (window.matchMedia) {
    const mq = window.matchMedia("(min-width: 901px)");
    const onChange = (e) => { if (e.matches) setOpen(false); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
}

/* ---------------- Animated visuals ------------------------------------
   Ambient drifting background, header shadow on scroll, reveal-on-scroll
   for sections/cards (including content rendered after this runs, via a
   MutationObserver), and a count-up for the home-page stat numbers.
   Everything is skipped for prefers-reduced-motion, and elements only
   start hidden once this adds .js-anim to <html>, so no-JS / reduced
   motion users always see the content. */
function initAnimations() {
  const reduced = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof IntersectionObserver !== "function") return;

  document.documentElement.classList.add("js-anim");

  const header = $(".site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* Legacy landing page only: the pre-beta landing page (kept
     unchanged on this branch) still uses the interactive particle
     background. Inner pages skip it entirely. */
  if (document.body.classList.contains("landing-page")) {
    const bg = document.createElement("div");
    bg.className = "ambient-bg";
    bg.setAttribute("aria-hidden", "true");
    bg.innerHTML = "<span></span><span></span><span></span><span></span><span></span>";
    document.body.insertBefore(bg, document.body.firstChild);


    /* Interactive particle background: lightly-visible aurora-coloured
       particles drift and twinkle inside the ambient layer around
       their home anchors, faintly linked to their neighbours.  When
       the cursor comes close, nearby particles gather toward it,
       brighten, and link to it; when the cursor moves away they spring
       back to normal.  Nothing appears at or follows the cursor, and
       the native cursor, content and layout are all untouched. */
    (function initParticles() {
      const canvas = document.createElement("canvas");
      canvas.className = "bg-particles";
      canvas.setAttribute("aria-hidden", "true");
      bg.appendChild(canvas);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      /* Every point uses a single colour (cyan) on all pages. The
         landing page still gets more particles and clearer lines. */
      const COLORS = [[34, 211, 238]];
      const isLanding = document.body.classList.contains("landing-page");
      const PARTICLE_COLORS = COLORS;
      /* Landing: a higher number of interacting points — more particles,
         linked over a wider span, and a larger cursor interaction radius. */
      const LINK_DIST = isLanding ? 150 : 115;
      const CURSOR_DIST = isLanding ? 240 : 175;
      let particles = [];
      let W = 0, H = 0;
      const mouse = { x: -9999, y: -9999, active: false };
      /* Smoothed cursor velocity (landing page only): nearby particles
         pick it up and travel along with the cursor for a bit. */
      let prevMouse = { x: -9999, y: -9999 };
      let cursorVel = { x: 0, y: 0 };

      /* Each particle has a "home" anchor it springs back to: it idles
         around home, drifts toward the cursor when the cursor comes
         close, and returns home once the cursor moves away. */
      function makeParticle() {
        const x = Math.random() * W, y = Math.random() * H;
        return {
          x: x, y: y, hx: x, hy: y,
          vx: 0, vy: 0,
          r: isLanding ? 1.3 + Math.random() * 2.0 : 1.1 + Math.random() * 1.6,
          color: PARTICLE_COLORS[(Math.random() * PARTICLE_COLORS.length) | 0],
          phase: Math.random() * Math.PI * 2
        };
      }
      function resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const oldW = W, oldH = H;
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (oldW > 0 && oldH > 0) {
          const fx = W / oldW, fy = H / oldH;
          particles.forEach((p) => {
            p.hx *= fx; p.hy *= fy;
            p.x *= fx; p.y *= fy;
          });
        }
        const target = Math.max(35, Math.min(
          isLanding ? 260 : 110,
          Math.round(W * H / (isLanding ? 5200 : 14000))));
        while (particles.length < target) particles.push(makeParticle());
        particles.length = Math.min(particles.length, target);
      }
      resize();
      let resizeTimer = null;
      window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, 150);
      }, { passive: true });

      window.addEventListener("pointermove", (e) => {
        if (e.pointerType && e.pointerType !== "mouse") return;
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.active = true;
      }, { passive: true });
      document.addEventListener("pointerleave", () => { mouse.active = false; });

      function frame(now) {
        ctx.clearRect(0, 0, W, H);
        if (mouse.active && prevMouse.x > -9000) {
          cursorVel.x = cursorVel.x * 0.55 + (mouse.x - prevMouse.x) * 0.45;
          cursorVel.y = cursorVel.y * 0.55 + (mouse.y - prevMouse.y) * 0.45;
        } else {
          cursorVel.x *= 0.85;
          cursorVel.y *= 0.85;
        }
        prevMouse.x = mouse.x;
        prevMouse.y = mouse.y;

        /* links between neighbouring particles */
        ctx.lineWidth = 1;
        for (let i = 0; i < particles.length; i++) {
          const a = particles[i];
          for (let j = i + 1; j < particles.length; j++) {
            const b = particles[j];
            const dx = a.x - b.x, dy = a.y - b.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < LINK_DIST * LINK_DIST) {
              let alpha = (isLanding ? 0.22 : 0.07) * (1 - Math.sqrt(d2) / LINK_DIST);
              if (isLanding) {
                /* Landing only: connecting lines appear solely near the
                   cursor, fading out with distance from it. */
                if (!mouse.active) continue;
                const near = Math.min(
                  Math.hypot(a.x - mouse.x, a.y - mouse.y),
                  Math.hypot(b.x - mouse.x, b.y - mouse.y));
                const cursorFactor = 1 - near / CURSOR_DIST;
                if (cursorFactor <= 0) continue;
                alpha *= cursorFactor;
              }
              ctx.strokeStyle =
                (isLanding ? "rgba(34,211,238," : "rgba(167,139,250,") + alpha + ")";
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }

        for (const p of particles) {
          /* Spring toward the (slowly wandering) home anchor — this is
             what brings the particle back to normal once the cursor
             has moved away. */
          const wanderAmp = isLanding ? 14 : 7;
          const homeX = p.hx + Math.sin(now / (isLanding ? 1800 : 2800) + p.phase) * wanderAmp;
          const homeY = p.hy + Math.cos(now / (isLanding ? 2200 : 3400) + p.phase) * wanderAmp;
          p.vx += (homeX - p.x) * 0.018;
          p.vy += (homeY - p.y) * 0.018;

          /* Cursor close by: come toward it (with a slight swirl),
             brighten, and link to it. On the landing page the link is
             drawn much more clearly and the particle also picks up the
             cursor's movement, travelling along with it for a bit.
             The spring above wins back once the cursor leaves. */
          let glowBoost = 0;
          if (mouse.active) {
            const dx = mouse.x - p.x, dy = mouse.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d < CURSOR_DIST && d > 0.01) {
              const pull = 1 - d / CURSOR_DIST;
              const nx = dx / d, ny = dy / d; /* particle -> cursor */
              if (isLanding) {
                /* Closed shape: settle onto a ring around the cursor
                   (keeping your current angle around it), swirl gently
                   along the ring, and travel with the cursor's movement.
                   The clear cursor links + gated neighbour links trace
                   the closed loop. */
                const RING_R = 95;
                const ringX = mouse.x - nx * RING_R;
                const ringY = mouse.y - ny * RING_R;
                p.vx += (ringX - p.x) * 0.055 * pull + ny * pull * 0.018 +
                  cursorVel.x * 0.055 * pull;
                p.vy += (ringY - p.y) * 0.055 * pull - nx * pull * 0.018 +
                  cursorVel.y * 0.055 * pull;
              } else {
                const f = pull * 0.045;
                p.vx += nx * f - ny * f * 0.35;
                p.vy += ny * f + nx * f * 0.35;
              }
              glowBoost = pull;
              ctx.lineWidth = isLanding ? 1.6 : 1;
              ctx.strokeStyle = isLanding
                ? "rgba(34,211,238," + (0.8 * glowBoost) + ")"
                : "rgba(255,178,122," + (0.28 * glowBoost) + ")";
              ctx.beginPath();
              ctx.moveTo(mouse.x, mouse.y);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
            }
          }

          /* Damping + speed cap, then integrate */
          p.vx *= 0.92;
          p.vy *= 0.92;
          const speed = Math.hypot(p.vx, p.vy);
          const maxSpeed = isLanding ? 3.2 : 2.4;
          if (speed > maxSpeed) { p.vx = p.vx / speed * maxSpeed; p.vy = p.vy / speed * maxSpeed; }
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -10) p.x = -10; else if (p.x > W + 10) p.x = W + 10;
          if (p.y < -10) p.y = -10; else if (p.y > H + 10) p.y = H + 10;

          const twinkle = (isLanding ? 0.52 : 0.38) + 0.28 * Math.sin(now / 900 + p.phase);
          const alpha = Math.min(1, twinkle + glowBoost * 0.55);
          const rgb = p.color.join(",");
          ctx.fillStyle = "rgba(" + rgb + "," + (alpha * 0.35) + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(" + rgb + "," + alpha + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    })();
  }


  const countUp = (el) => {
    const target = Number(String(el.textContent).trim());
    if (!Number.isFinite(target) || el.dataset.counted === "1") return;
    el.dataset.counted = "1";
    const duration = 900;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = String(target);
    };
    el.textContent = "0";
    requestAnimationFrame(tick);
  };

  const REVEAL_SEL =
    ".hero, .page-hero, .search-panel, .panel, .res-tile, .sub-card, .compiler-section, .empty";
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      io.unobserve(el);
      el.classList.add("in-view");
      /* Drop the stagger delay (and the reveal classes) once the entrance
         has played so hover transitions on the element stay snappy. */
      setTimeout(() => {
        el.style.transitionDelay = "";
        el.classList.remove("reveal", "in-view");
      }, 1100);
      $$(".stat strong", el).forEach(countUp);
      if (el.classList.contains("stat")) {
        const strong = el.querySelector("strong");
        if (strong) countUp(strong);
      }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });

  const watched = new WeakSet();
  const watch = (root) => {
    if (!root || !root.querySelectorAll) return;
    const found = [];
    if (root.nodeType === 1 && root.matches(REVEAL_SEL)) found.push(root);
    root.querySelectorAll(REVEAL_SEL).forEach((el) => found.push(el));
    let i = 0;
    found.forEach((el) => {
      if (watched.has(el) || el.classList.contains("in-view")) return;
      watched.add(el);
      el.classList.add("reveal");
      el.style.transitionDelay = Math.min(i, 5) * 70 + "ms";
      i++;
      io.observe(el);
    });
    /* Home stats: numbers are written by home.js after initCommon(), so
       watch for the value landing and count up to it. */
    $$(".stat strong[id^='homeStat']", root.nodeType === 1 ? root : document)
      .concat(root.id && root.id.indexOf("homeStat") === 0 ? [root] : []).forEach((el) => {
        if (el.dataset.countWatch === "1") return;
        el.dataset.countWatch = "1";
        const mo = new MutationObserver(() => {
          if (/^\d+$/.test(String(el.textContent).trim())) { countUp(el); mo.disconnect(); }
        });
        mo.observe(el, { childList: true, characterData: true, subtree: true });
        if (/^\d+$/.test(String(el.textContent).trim())) countUp(el);
      });
  };
  watch(document.body);
  if (typeof MutationObserver === "function") {
    new MutationObserver((mutations) => {
      mutations.forEach((m) => m.addedNodes.forEach((n) => watch(n)));
    }).observe(document.body, { childList: true, subtree: true });
  }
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
    '<span class="icon-host" data-icon="layers" aria-hidden="true"></span> ' + esc(s.name) + "</span>";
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
  label.innerHTML = '<span class="icon-host" data-icon="layers" aria-hidden="true"></span> Subject';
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
      const base = opts.href || (window.location.pathname.split("/").pop() || "portal.html");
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

/* ---------------- Current subject shown in the top bar --------------
   The selected subject gets a compact strip in the header's second row:
   its name plus direct links to that subject's Modules and Experiments,
   and a way to change the subject. */
let topSubjectRendering = false;
function renderTopSubject() {
  if (topSubjectRendering) return;
  const slot = $("#topSubjectSlot");
  if (!slot) return;
  topSubjectRendering = true;
  try {
    const sid = resolveSubjectId();
    const s = sid ? getSubjectById(sid) : null;
    let block = document.getElementById("topSubject");
    if (!s) { if (block) block.remove(); return; }
    if (!block) {
      block = document.createElement("div");
      block.className = "topbar-subject";
      block.id = "topSubject";
      slot.appendChild(block);
    }
    block.textContent = "";

    const label = document.createElement("span");
    label.className = "topbar-subject-label";
    label.textContent = "Current subject";
    block.appendChild(label);

    const name = document.createElement("strong");
    name.className = "topbar-subject-name";
    name.textContent = s.name;
    block.appendChild(name);

    const links = document.createElement("span");
    links.className = "topbar-subject-links";
    [["Modules", "modules.html"], ["Experiments", "experiments.html"]].forEach((pair) => {
      const a = document.createElement("a");
      a.href = withSubject(pair[1], sid);
      a.setAttribute("data-nav", "");
      a.textContent = pair[0];
      links.appendChild(a);
    });
    const change = document.createElement("a");
    change.href = "subjects.html";
    change.setAttribute("data-nav", "");
    change.className = "topbar-subject-change";
    change.textContent = "Change subject →";
    links.appendChild(change);
    block.appendChild(links);
  } finally {
    topSubjectRendering = false;
  }
}
window.renderTopSubject = renderTopSubject;
/* Backwards-compatible alias for anything that still calls the old name. */
window.renderSidebarSubject = renderTopSubject;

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
  renderTopSubject();
  initTopNav();
  initAnimations();
  initPageTransitions();
  initTopAvatar();
  initUrlSafety();
  if (activeNavId) setActiveNav(activeNavId);
}
