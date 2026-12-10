/* =====================================================================
   careers.js  -  Career page: career options created by the user.

   The page starts EMPTY by design.  Options are created in Edit Mode
   (?edit=1 or Ctrl+Shift+E) with "+ Add career option", then edited
   or deleted from each card.  Each option records what the role is,
   the skills it needs, a step-by-step roadmap, and free-form outlook
   notes (demand / salary range / anything the student wants).

   Storage reuses the MBUData store: entries live under the "careers"
   key of "mbu-portal-data-v1", so they travel with the normal
   Export / Import / Reset controls and stay in this browser.
   ===================================================================== */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (v) => window.esc(String(v == null ? "" : v));

  /* ---------------- storage helpers ---------------- */
  function readCareers() {
    if (!window.MBUData) return [];
    const list = window.MBUData.getState().careers;
    if (!Array.isArray(list)) return [];
    return list.filter((c) => c && typeof c === "object");
  }
  function writeCareers(list) {
    if (!window.MBUData) return false;
    return window.MBUData.setState({ careers: list }) !== false;
  }
  function subjectId() {
    return typeof window.resolveSubjectId === "function" ? window.resolveSubjectId() : "";
  }
  function newId() {
    return "career-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 7);
  }
  function splitList(value) {
    return String(value || "").split(",").map((s) => s.trim()).filter(Boolean);
  }
  function splitLines(value) {
    return String(value || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  function joinList(value) {
    return Array.isArray(value) ? value.join(", ") : String(value || "");
  }
  function joinLines(value) {
    return Array.isArray(value) ? value.join("\n") : String(value || "");
  }
  function failSave() {
    window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
  }

  /* ---------------- add / edit / delete (Edit Mode only) ---------------- */
  function promptFields(entry) {
    const c = entry || {};
    return [
      { key: "title", label: "Career title", required: true,
        value: c.title || "", placeholder: "e.g. Machine Learning Engineer" },
      { key: "overview", label: "What this role does", type: "textarea",
        value: c.overview || "", placeholder: "One or two lines about the job…" },
      { key: "skills", label: "Skills needed (comma separated)", value: joinList(c.skills),
        placeholder: "e.g. Python, SQL, ML, Communication" },
      { key: "steps", label: "Roadmap (one step per line)", type: "textarea",
        value: joinLines(c.steps),
        placeholder: "Learn the basics\nBuild projects\nApply for internships" },
      { key: "outlook", label: "Outlook / notes", value: c.outlook || "",
        placeholder: "e.g. High demand · ₹8–15 LPA at entry level" },
      { key: "link", label: "Useful link (optional)", value: c.link || "",
        placeholder: "https://…" }
    ];
  }

  function applyValues(values, entry) {
    entry.title = String(values.title || "").trim();
    entry.overview = String(values.overview || "").trim();
    entry.skills = splitList(values.skills);
    entry.steps = splitLines(values.steps);
    entry.outlook = String(values.outlook || "").trim();
    entry.link = String(values.link || "").trim();
    entry.updatedAt = new Date().toISOString();
    return entry;
  }

  async function addCareer() {
    const values = await window.MBUAdmin.prompt("Add career option", promptFields(null),
      { okLabel: "Save option" });
    if (!values || !String(values.title || "").trim()) return;

    const entry = applyValues(values, {
      id: newId(),
      subjectId: subjectId(),
      createdAt: new Date().toISOString()
    });
    const list = readCareers();
    list.unshift(entry);
    if (!writeCareers(list)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("Career option added");
  }

  async function editCareer(id) {
    const list = readCareers();
    const idx = list.findIndex((c) => c.id === id);
    if (idx < 0) return;

    const values = await window.MBUAdmin.prompt("Edit career option", promptFields(list[idx]),
      { okLabel: "Save changes" });
    if (!values || !String(values.title || "").trim()) return;

    list[idx] = applyValues(values, list[idx]);
    if (!writeCareers(list)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("Career option updated");
  }

  async function deleteCareer(id) {
    const list = readCareers();
    const entry = list.find((c) => c.id === id);
    if (!entry) return;
    const ok = await window.MBUAdmin.confirm(
      'Delete "' + entry.title + '"? This cannot be undone.',
      { okLabel: "Delete", title: "Delete career option" }
    );
    if (!ok) return;
    if (!writeCareers(list.filter((c) => c.id !== id))) { failSave(); return; }
    render();
    window.MBUAdmin.toast("Career option deleted");
  }

  /* ---------------- rendering ---------------- */
  function safeLink(url) {
    return (typeof safeUrl === "function") ? safeUrl(url, "href") : String(url || "");
  }

  function cardHtml(entry, index) {
    const meta = [];
    if (entry.outlook) meta.push('<span class="badge">' + esc(entry.outlook) + "</span>");
    const subject = entry.subjectId && typeof window.getSubjectName === "function"
      ? window.getSubjectName(entry.subjectId) : "";
    if (subject) meta.push('<span class="badge">' + esc(subject) + "</span>");

    const skills = Array.isArray(entry.skills) ? entry.skills.filter(Boolean) : [];
    const steps = Array.isArray(entry.steps) ? entry.steps.filter(Boolean) : [];
    const link = safeLink(entry.link);

    return '<article class="card career-card" role="listitem" style="--i:' + index + '">' +
      '<div class="card-top"><span class="exp-tag">CAREER</span>' +
      (entry.outlook ? '<span class="badge">' + esc(entry.outlook) + "</span>" : "") + "</div>" +
      "<h3>" + esc(entry.title || "Untitled career option") + "</h3>" +
      (entry.overview ? '<p class="desc">' + esc(entry.overview) + "</p>" : "") +
      (meta.length ? '<div class="card-meta">' + meta.join("") + "</div>" : "") +
      (skills.length
        ? '<p class="desc"><strong>Skills needed:</strong></p>' +
          '<div class="chips" role="group" aria-label="Skills needed">' +
          skills.map((s) => '<span class="chip">' + esc(s) + "</span>").join("") + "</div>"
        : "") +
      (steps.length
        ? '<p class="desc"><strong>Roadmap</strong></p>' +
          '<ol class="career-steps">' +
          steps.map((s) => "<li>" + esc(s) + "</li>").join("") + "</ol>"
        : "") +
      (link
        ? '<div class="card-actions"><a class="btn btn-primary" href="' + esc(link) +
          '" target="_blank" rel="noopener noreferrer">View link <span class="icon-host" data-icon="external-link"></span></a></div>'
        : "") +
      '<div class="card-actions adm-ui">' +
      '<button class="btn btn-ghost" type="button" data-career-edit="' + esc(entry.id) + '"><span class="icon-host" data-icon="pencil"></span> Edit</button>' +
      '<button class="btn btn-adm-danger" type="button" data-career-del="' + esc(entry.id) + '"><span class="icon-host" data-icon="trash"></span> Delete</button>' +
      "</div></article>";
  }

  function render() {
    const grid = $("#careerGrid");
    const empty = $("#careerEmpty");
    if (!grid) return;
    const list = readCareers();

    grid.innerHTML = list.map(cardHtml).join("");
    if (empty) empty.style.display = list.length ? "none" : "";
    grid.style.display = list.length ? "" : "none";

    /* The "Add career option" button lives in career.html and is bound
       once in start() (same pattern as projects.html). */
    grid.querySelectorAll("[data-career-edit]").forEach((btn) => {
      btn.addEventListener("click", () => editCareer(btn.dataset.careerEdit));
    });
    grid.querySelectorAll("[data-career-del]").forEach((btn) => {
      btn.addEventListener("click", () => deleteCareer(btn.dataset.careerDel));
    });
  }

  /* ---------------- start ---------------- */
  function start() {
    initCommon("career");
    render();

    const addBtn = $("#careerAddBtn");
    if (addBtn) addBtn.addEventListener("click", addCareer);

    window.addEventListener("mbu:data-changed", render);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
