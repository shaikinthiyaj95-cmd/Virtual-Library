/* =====================================================================
   skills.js  -  Skills page: skills learned and skills to be learned.

   Both lists start EMPTY by design.  Entries are added in Edit Mode
   (?edit=1 or Ctrl+Shift+E) with the section's add button, edited or
   deleted from each card, and a "to be learned" entry can be moved to
   "Learned" with its ✓ button once you actually know it.

   Storage reuses the MBUData store: entries live under the "skills"
   key ({ learned: [...], toLearn: [...] }) of "mbu-portal-data-v1",
   so they travel with the normal Export / Import / Reset controls.
   ===================================================================== */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (v) => window.esc(String(v == null ? "" : v));
  const KINDS = ["learned", "toLearn"];

  /* ---------------- storage helpers ---------------- */
  function cleanList(list) {
    return (Array.isArray(list) ? list : [])
      .filter((item) => item && typeof item === "object");
  }
  function readSkills() {
    const stored = window.MBUData ? window.MBUData.getState().skills : null;
    const skills = (stored && typeof stored === "object") ? stored : {};
    return { learned: cleanList(skills.learned), toLearn: cleanList(skills.toLearn) };
  }
  function writeSkills(skills) {
    if (!window.MBUData) return false;
    return window.MBUData.setState({ skills: skills }) !== false;
  }
  function subjectId() {
    return typeof window.resolveSubjectId === "function" ? window.resolveSubjectId() : "";
  }
  function newId() {
    return "skill-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 7);
  }
  function failSave() {
    window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
  }

  /* ---------------- add / edit / delete / move (Edit Mode only) ---------------- */
  function promptFields(kind, entry) {
    const s = entry || {};
    const fields = [
      { key: "name", label: "Skill name", required: true,
        value: s.name || "", placeholder: "e.g. Python, SQL, Power BI…" },
      { key: "category", label: "Category", value: s.category || "",
        placeholder: "e.g. Programming, Data, Tools, Design…" }
    ];
    if (kind === "learned") {
      fields.push({ key: "level", label: "Level",
        value: s.level || "", placeholder: "Beginner · Intermediate · Advanced · Expert" });
    } else {
      fields.push({ key: "priority", label: "Priority",
        value: s.priority || "", placeholder: "High · Medium · Low" });
      fields.push({ key: "target", label: "Target (by when)",
        value: s.target || "", placeholder: "e.g. Dec 2026" });
    }
    fields.push({ key: "link", label: kind === "learned" ? "Certificate / proof link (optional)" : "Course / resource link (optional)",
      value: s.link || "", placeholder: "https://…" });
    fields.push({ key: "notes", label: kind === "learned" ? "Notes" : "Plan / why you want to learn it",
      type: "textarea", value: s.notes || "",
      placeholder: kind === "learned" ? "Projects or certificates that prove it…" : "How you plan to learn it…" });
    return fields;
  }

  function applyValues(kind, values, entry) {
    entry.name = String(values.name || "").trim();
    entry.category = String(values.category || "").trim();
    entry.link = String(values.link || "").trim();
    entry.notes = String(values.notes || "").trim();
    if (kind === "learned") {
      entry.level = String(values.level || "").trim();
      delete entry.priority;
      delete entry.target;
    } else {
      entry.priority = String(values.priority || "").trim();
      entry.target = String(values.target || "").trim();
      delete entry.level;
    }
    entry.updatedAt = new Date().toISOString();
    return entry;
  }

  async function addSkill(kind) {
    const values = await window.MBUAdmin.prompt(
      kind === "learned" ? "Add learned skill" : "Add skill to learn",
      promptFields(kind, null), { okLabel: "Save skill" });
    if (!values || !String(values.name || "").trim()) return;

    const skills = readSkills();
    const entry = applyValues(kind, values, {
      id: newId(),
      subjectId: subjectId(),
      createdAt: new Date().toISOString()
    });
    skills[kind].unshift(entry);
    if (!writeSkills(skills)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("✓ Skill added");
  }

  async function editSkill(kind, id) {
    const skills = readSkills();
    const idx = skills[kind].findIndex((s) => s.id === id);
    if (idx < 0) return;

    const values = await window.MBUAdmin.prompt(
      kind === "learned" ? "Edit learned skill" : "Edit skill to learn",
      promptFields(kind, skills[kind][idx]), { okLabel: "Save changes" });
    if (!values || !String(values.name || "").trim()) return;

    skills[kind][idx] = applyValues(kind, values, skills[kind][idx]);
    if (!writeSkills(skills)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("✓ Skill updated");
  }

  async function deleteSkill(kind, id) {
    const skills = readSkills();
    const entry = skills[kind].find((s) => s.id === id);
    if (!entry) return;
    const ok = await window.MBUAdmin.confirm(
      'Delete "' + entry.name + '"? This cannot be undone.',
      { okLabel: "Delete", title: "Delete skill" }
    );
    if (!ok) return;
    skills[kind] = skills[kind].filter((s) => s.id !== id);
    if (!writeSkills(skills)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("Skill deleted");
  }

  /* Move a "to be learned" entry over to "Learned" (keeps name,
     category, link and notes; add the level afterwards with Edit). */
  function markLearned(id) {
    const skills = readSkills();
    const idx = skills.toLearn.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const entry = skills.toLearn.splice(idx, 1)[0];
    delete entry.priority;
    delete entry.target;
    if (!entry.level) entry.level = "";
    entry.updatedAt = new Date().toISOString();
    skills.learned.unshift(entry);
    if (!writeSkills(skills)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("✓ Moved to Learned — use ✎ to add your level");
  }

  /* ---------------- rendering ---------------- */
  function safeLink(url) {
    return (typeof safeUrl === "function") ? safeUrl(url, "href") : String(url || "");
  }

  function cardHtml(kind, entry, index) {
    const meta = [];
    if (entry.category) meta.push('<span class="badge">' + esc(entry.category) + "</span>");
    if (kind === "learned" && entry.level) {
      meta.push('<span class="badge">★ ' + esc(entry.level) + "</span>");
    }
    if (kind === "toLearn" && entry.priority) {
      meta.push('<span class="badge">Priority: ' + esc(entry.priority) + "</span>");
    }
    if (kind === "toLearn" && entry.target) {
      meta.push('<span class="badge">📅 ' + esc(entry.target) + "</span>");
    }
    const subject = entry.subjectId && typeof window.getSubjectName === "function"
      ? window.getSubjectName(entry.subjectId) : "";
    if (subject) meta.push('<span class="badge">◈ ' + esc(subject) + "</span>");

    const link = safeLink(entry.link);
    const tag = kind === "learned" ? "LEARNED" : "TO LEARN";

    return '<article class="card skill-card" role="listitem" style="--i:' + index + '">' +
      '<div class="card-top"><span class="exp-tag">' + tag + "</span>" +
      (entry.category ? '<span class="badge">' + esc(entry.category) + "</span>" : "") + "</div>" +
      "<h3>" + esc(entry.name || "Untitled skill") + "</h3>" +
      (entry.notes ? '<p class="desc">' + esc(entry.notes) + "</p>" : "") +
      (meta.length ? '<div class="card-meta">' + meta.join("") + "</div>" : "") +
      (link
        ? '<div class="card-actions"><a class="btn btn-primary" href="' + esc(link) +
          '" target="_blank" rel="noopener noreferrer">View link ↗</a></div>'
        : "") +
      '<div class="card-actions adm-ui">' +
      (kind === "toLearn"
        ? '<button class="btn btn-ghost" type="button" data-skill-learned="' + esc(entry.id) + '">✓ Mark learned</button>'
        : "") +
      '<button class="btn btn-ghost" type="button" data-skill-edit="' + esc(entry.id) + '">✎ Edit</button>' +
      '<button class="btn btn-adm-danger" type="button" data-skill-del="' + esc(entry.id) + '">🗑 Delete</button>' +
      "</div></article>";
  }

  function bindGrid(grid, kind) {
    if (!grid) return;
    grid.querySelectorAll("[data-skill-edit]").forEach((btn) => {
      btn.addEventListener("click", () => editSkill(kind, btn.dataset.skillEdit));
    });
    grid.querySelectorAll("[data-skill-del]").forEach((btn) => {
      btn.addEventListener("click", () => deleteSkill(kind, btn.dataset.skillDel));
    });
    grid.querySelectorAll("[data-skill-learned]").forEach((btn) => {
      btn.addEventListener("click", () => markLearned(btn.dataset.skillLearned));
    });
  }

  function renderSection(kind, gridId, emptyId) {
    const grid = $("#" + gridId);
    const empty = $("#" + emptyId);
    if (!grid) return;
    const list = readSkills()[kind];
    grid.innerHTML = list.map((entry, i) => cardHtml(kind, entry, i)).join("");
    if (empty) empty.style.display = list.length ? "none" : "";
    grid.style.display = list.length ? "" : "none";
    bindGrid(grid, kind);
  }

  function render() {
    renderSection("learned", "learnedGrid", "learnedEmpty");
    renderSection("toLearn", "toLearnGrid", "toLearnEmpty");
  }

  /* ---------------- start ---------------- */
  function start() {
    initCommon("skills");
    render();

    /* Static buttons bound once (same pattern as projects.html), so
       re-rendering can never swallow a click. */
    const learnedBtn = $("#skillAddLearnedBtn");
    if (learnedBtn) learnedBtn.addEventListener("click", () => addSkill("learned"));
    const toLearnBtn = $("#skillAddToLearnBtn");
    if (toLearnBtn) toLearnBtn.addEventListener("click", () => addSkill("toLearn"));

    window.addEventListener("mbu:data-changed", render);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
