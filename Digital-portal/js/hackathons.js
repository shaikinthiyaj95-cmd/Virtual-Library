/* =====================================================================
   hackathons.js  -  Hackathon page.

   Lists hackathon projects the student records for themselves.  The
   page starts EMPTY by design: entries are added in Edit Mode
   (?edit=1 or Ctrl+Shift+E) with the floating toolbar's
   "+ Add hackathon" button, then edited / deleted from each card.

   Storage reuses the MBUData store: entries live under the
   "hackathons" key of "mbu-portal-data-v1", so they travel with the
   normal Export / Import / Reset controls and stay in this browser.
   ===================================================================== */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (v) => window.esc(String(v == null ? "" : v));

  /* ---------------- storage helpers ---------------- */
  function readHackathons() {
    if (!window.MBUData) return [];
    const list = window.MBUData.getState().hackathons;
    if (!Array.isArray(list)) return [];
    return list.filter((h) => h && typeof h === "object");
  }
  function writeHackathons(list) {
    if (!window.MBUData) return false;
    return window.MBUData.setState({ hackathons: list }) !== false;
  }
  function subjectId() {
    return typeof window.resolveSubjectId === "function" ? window.resolveSubjectId() : "";
  }
  function newId() {
    return "hack-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 7);
  }
  function splitList(value) {
    return String(value || "").split(",").map((s) => s.trim()).filter(Boolean);
  }
  function joinList(value) {
    return Array.isArray(value) ? value.join(", ") : String(value || "");
  }

  /* ---------------- add / edit / delete (Edit Mode only) ---------------- */
  function promptFields(entry) {
    const h = entry || {};
    return [
      { key: "name", label: "Hackathon / project name", required: true,
        value: h.name || "", placeholder: "e.g. MediTrack AI" },
      { key: "event", label: "Event name", value: h.event || "",
        placeholder: "e.g. Smart India Hackathon" },
      { key: "date", label: "Date", value: h.date || "",
        placeholder: "e.g. Mar 2026" },
      { key: "venue", label: "Venue / mode", value: h.venue || "",
        placeholder: "e.g. Campus · Offline, or Online" },
      { key: "team", label: "Team (names, comma separated)", value: joinList(h.team),
        placeholder: "e.g. Ananya, Rohan, Meera" },
      { key: "tech", label: "Tech stack (comma separated)", value: joinList(h.tech),
        placeholder: "e.g. Python, React, PostgreSQL" },
      { key: "outcome", label: "Outcome", value: h.outcome || "",
        placeholder: "e.g. Winner, Finalist, Participated" },
      { key: "link", label: "Project / GitHub link (optional)", value: h.link || "",
        placeholder: "https://github.com/..." },
      { key: "description", label: "What you built", type: "textarea",
        value: h.description || "", placeholder: "One or two lines about the project…" }
    ];
  }

  function valuesToEntry(values, base) {
    const entry = base || {};
    entry.name = String(values.name || "").trim();
    entry.event = String(values.event || "").trim();
    entry.date = String(values.date || "").trim();
    entry.venue = String(values.venue || "").trim();
    entry.team = splitList(values.team);
    entry.tech = splitList(values.tech);
    entry.outcome = String(values.outcome || "").trim();
    entry.link = String(values.link || "").trim();
    entry.description = String(values.description || "").trim();
    entry.updatedAt = new Date().toISOString();
    return entry;
  }

  async function addHackathon() {
    const values = await window.MBUAdmin.prompt("Add hackathon", promptFields(null),
      { okLabel: "Save hackathon" });
    if (!values || !String(values.name || "").trim()) return;

    const entry = valuesToEntry(values, {
      id: newId(),
      subjectId: subjectId(),
      createdAt: new Date().toISOString()
    });
    const list = readHackathons();
    list.unshift(entry);
    if (!writeHackathons(list)) {
      window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
      return;
    }
    render();
    window.MBUAdmin.toast("Hackathon added");
  }

  async function editHackathon(id) {
    const list = readHackathons();
    const idx = list.findIndex((h) => h.id === id);
    if (idx < 0) return;

    const values = await window.MBUAdmin.prompt("Edit hackathon", promptFields(list[idx]),
      { okLabel: "Save changes" });
    if (!values || !String(values.name || "").trim()) return;

    list[idx] = valuesToEntry(values, list[idx]);
    if (!writeHackathons(list)) {
      window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
      return;
    }
    render();
    window.MBUAdmin.toast("Hackathon updated");
  }

  async function deleteHackathon(id) {
    const list = readHackathons();
    const entry = list.find((h) => h.id === id);
    if (!entry) return;
    const ok = await window.MBUAdmin.confirm(
      'Delete "' + entry.name + '"? This cannot be undone.',
      { okLabel: "Delete", title: "Delete hackathon" }
    );
    if (!ok) return;
    if (!writeHackathons(list.filter((h) => h.id !== id))) {
      window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
      return;
    }
    render();
    window.MBUAdmin.toast("Hackathon deleted");
  }

  /* ---------------- rendering ---------------- */
  function safeLink(url) {
    return (typeof safeUrl === "function") ? safeUrl(url, "href") : String(url || "");
  }

  function cardHtml(entry, index) {
    const meta = [];
    if (entry.event) meta.push('<span class="badge">Event: ' + esc(entry.event) + "</span>");
    if (entry.date) meta.push('<span class="badge"><span class="icon-host" data-icon="calendar"></span> ' + esc(entry.date) + "</span>");
    if (entry.venue) meta.push('<span class="badge">' + esc(entry.venue) + "</span>");
    if (entry.outcome) meta.push('<span class="badge">' + esc(entry.outcome) + "</span>");
    const subject = entry.subjectId && typeof window.getSubjectName === "function"
      ? window.getSubjectName(entry.subjectId) : "";
    if (subject) meta.push('<span class="badge">' + esc(subject) + "</span>");

    const team = Array.isArray(entry.team) ? entry.team.filter(Boolean) : [];
    const tech = Array.isArray(entry.tech) ? entry.tech.filter(Boolean) : [];
    const link = safeLink(entry.link);

    return '<article class="card hack-card" role="listitem" style="--i:' + index + '">' +
      '<div class="card-top"><span class="exp-tag">HACKATHON</span>' +
      (entry.event ? '<span class="badge">' + esc(entry.event) + "</span>" : "") + "</div>" +
      "<h3>" + esc(entry.name || "Untitled hackathon") + "</h3>" +
      (entry.description ? '<p class="desc">' + esc(entry.description) + "</p>" : "") +
      (meta.length ? '<div class="card-meta">' + meta.join("") + "</div>" : "") +
      (team.length ? '<p class="desc"><strong>Team:</strong> ' + esc(team.join(", ")) + "</p>" : "") +
      (tech.length
        ? '<div class="chips" role="group" aria-label="Tech stack">' +
          tech.map((t) => '<span class="chip">' + esc(t) + "</span>").join("") + "</div>"
        : "") +
      (link
        ? '<div class="card-actions"><a class="btn btn-primary" href="' + esc(link) +
          '" target="_blank" rel="noopener noreferrer">View project <span class="icon-host" data-icon="external-link"></span></a></div>'
        : "") +
      '<div class="card-actions adm-ui">' +
      '<button class="btn btn-ghost" type="button" data-hack-edit="' + esc(entry.id) + '"><span class="icon-host" data-icon="pencil"></span> Edit</button>' +
      '<button class="btn btn-adm-danger" type="button" data-hack-del="' + esc(entry.id) + '"><span class="icon-host" data-icon="trash"></span> Delete</button>' +
      "</div></article>";
  }

  function render() {
    const grid = $("#hackGrid");
    const empty = $("#hackEmpty");
    if (!grid) return;
    const list = readHackathons();

    grid.innerHTML = list.map(cardHtml).join("");
    if (empty) empty.style.display = list.length ? "none" : "";
    grid.style.display = list.length ? "" : "none";

    /* The "Add hackathon" button lives in hackathon.html and is bound
       once in start() (same pattern as projects.html), so re-rendering
       can never swallow a click. */
    grid.querySelectorAll("[data-hack-edit]").forEach((btn) => {
      btn.addEventListener("click", () => editHackathon(btn.dataset.hackEdit));
    });
    grid.querySelectorAll("[data-hack-del]").forEach((btn) => {
      btn.addEventListener("click", () => deleteHackathon(btn.dataset.hackDel));
    });
  }

  /* ---------------- start ---------------- */
  function start() {
    initCommon("hackathon");
    render();

    const addBtn = $("#hackAddBtn");
    if (addBtn) addBtn.addEventListener("click", addHackathon);

    window.addEventListener("mbu:data-changed", render);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
