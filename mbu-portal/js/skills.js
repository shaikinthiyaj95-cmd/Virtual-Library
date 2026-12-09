/* =====================================================================
   skills.js  -  Skills page: two ways to show your skills — hands-on
   experience and certifications — plus skills learned / to be learned.

   All lists start EMPTY by design.  Entries are added in Edit Mode
   (?edit=1 or Ctrl+Shift+E) with the section's add button, edited or
   deleted from each card, and a "to be learned" entry can be moved to
   "Learned" with its check button once you actually know it.

   Storage reuses the MBUData store: entries live under the "skills"
   key ({ learned, toLearn, handsOn, certifications }) of
   "mbu-portal-data-v1", so they travel with the normal Export /
   Import / Reset controls.
   ===================================================================== */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (v) => window.esc(String(v == null ? "" : v));
  const KINDS = ["learned", "toLearn", "handsOn", "certifications"];
  const KIND_TITLES = {
    learned: "skill",
    toLearn: "skill to learn",
    handsOn: "hands-on entry",
    certifications: "certification"
  };

  /* ---------------- storage helpers ---------------- */
  function cleanList(list) {
    return (Array.isArray(list) ? list : [])
      .filter((item) => item && typeof item === "object");
  }
  function readSkills() {
    const stored = window.MBUData ? window.MBUData.getState().skills : null;
    const skills = (stored && typeof stored === "object") ? stored : {};
    return {
      learned: cleanList(skills.learned),
      toLearn: cleanList(skills.toLearn),
      handsOn: cleanList(skills.handsOn),
      certifications: cleanList(skills.certifications)
    };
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
    /* First field differs per track: a skill name, something you built,
       or the name of a certificate. */
    const first = {
      learned: { label: "Skill name", placeholder: "e.g. Python, SQL, Power BI…" },
      toLearn: { label: "Skill name", placeholder: "e.g. TensorFlow, dbt, Tableau…" },
      handsOn: { label: "Hands-on title", placeholder: "e.g. Built a Titanic survival predictor…" },
      certifications: { label: "Certification name", placeholder: "e.g. Google Data Analytics Certificate…" }
    }[kind] || { label: "Skill name", placeholder: "e.g. Python, SQL, Power BI…" };
    const fields = [
      { key: "name", label: first.label, required: true,
        value: s.name || "", placeholder: first.placeholder },
      { key: "category",
        label: kind === "certifications" ? "Issuer / provider" : "Category",
        value: s.category || "",
        placeholder: kind === "certifications"
          ? "e.g. Google · Coursera · AWS · Microsoft"
          : "e.g. Programming, Data, Tools, Design…" }
    ];
    if (kind === "learned" || kind === "handsOn") {
      fields.push({ key: "level",
        label: kind === "handsOn" ? "Proficiency" : "Level",
        value: s.level || "", placeholder: "Beginner · Intermediate · Advanced · Expert" });
    } else if (kind === "toLearn") {
      fields.push({ key: "priority", label: "Priority",
        value: s.priority || "", placeholder: "High · Medium · Low" });
      fields.push({ key: "target", label: "Target (by when)",
        value: s.target || "", placeholder: "e.g. Dec 2026" });
    } else if (kind === "certifications") {
      fields.push({ key: "issued", label: "Issued (date)",
        value: s.issued || "", placeholder: "e.g. Nov 2026" });
      fields.push({ key: "credentialId", label: "Credential ID (optional)",
        value: s.credentialId || "", placeholder: "e.g. ABC123…" });
    }
    const linkLabels = {
      learned: "Certificate / proof link (optional)",
      toLearn: "Course / resource link (optional)",
      handsOn: "Project / demo / GitHub link (optional)",
      certifications: "Verify / certificate link (optional)"
    };
    fields.push({ key: "link", label: linkLabels[kind] || linkLabels.learned,
      value: s.link || "", placeholder: "https://…" });
    const noteHints = {
      learned: { label: "Notes", placeholder: "Projects or certificates that prove it…" },
      toLearn: { label: "Plan / why you want to learn it", placeholder: "How you plan to learn it…" },
      handsOn: { label: "What you built or did", placeholder: "Tools used, what it does, what you learned…" },
      certifications: { label: "Notes", placeholder: "Skills covered, score, expiry…" }
    };
    const hint = noteHints[kind] || noteHints.learned;
    fields.push({ key: "notes", label: hint.label,
      type: "textarea", value: s.notes || "", placeholder: hint.placeholder });
    return fields;
  }

  function applyValues(kind, values, entry) {
    entry.name = String(values.name || "").trim();
    entry.category = String(values.category || "").trim();
    entry.link = String(values.link || "").trim();
    entry.notes = String(values.notes || "").trim();
    /* Keep only the fields that belong to this track. */
    entry.level = (kind === "learned" || kind === "handsOn")
      ? String(values.level || "").trim() : "";
    entry.priority = kind === "toLearn" ? String(values.priority || "").trim() : "";
    entry.target = kind === "toLearn" ? String(values.target || "").trim() : "";
    entry.issued = kind === "certifications" ? String(values.issued || "").trim() : "";
    entry.credentialId = kind === "certifications"
      ? String(values.credentialId || "").trim() : "";
    ["level", "priority", "target", "issued", "credentialId"].forEach((k) => {
      if (!entry[k]) delete entry[k];
    });
    entry.updatedAt = new Date().toISOString();
    return entry;
  }

  async function addSkill(kind) {
    const values = await window.MBUAdmin.prompt(
      "Add " + (KIND_TITLES[kind] || "skill"),
      promptFields(kind, null), { okLabel: "Save" });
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
    window.MBUAdmin.toast("Added: " + entry.name);
  }

  async function editSkill(kind, id) {
    const skills = readSkills();
    const idx = skills[kind].findIndex((s) => s.id === id);
    if (idx < 0) return;

    const values = await window.MBUAdmin.prompt(
      "Edit " + (KIND_TITLES[kind] || "skill"),
      promptFields(kind, skills[kind][idx]), { okLabel: "Save changes" });
    if (!values || !String(values.name || "").trim()) return;

    skills[kind][idx] = applyValues(kind, values, skills[kind][idx]);
    if (!writeSkills(skills)) { failSave(); return; }
    render();
    window.MBUAdmin.toast("Skill updated");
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
    window.MBUAdmin.toast("Moved to Learned — use Edit to add your level");
  }

  /* ---------------- rendering ---------------- */
  function safeLink(url) {
    return (typeof safeUrl === "function") ? safeUrl(url, "href") : String(url || "");
  }

  function cardHtml(kind, entry, index) {
    const meta = [];
    if (entry.category) meta.push('<span class="badge">' + esc(entry.category) + "</span>");
    if ((kind === "learned" || kind === "handsOn") && entry.level) {
      meta.push('<span class="badge"><span class="icon-host" data-icon="star"></span> ' + esc(entry.level) + "</span>");
    }
    if (kind === "toLearn" && entry.priority) {
      meta.push('<span class="badge">Priority: ' + esc(entry.priority) + "</span>");
    }
    if (kind === "toLearn" && entry.target) {
      meta.push('<span class="badge"><span class="icon-host" data-icon="calendar"></span> ' + esc(entry.target) + "</span>");
    }
    if (kind === "certifications" && entry.issued) {
      meta.push('<span class="badge"><span class="icon-host" data-icon="calendar"></span> Issued ' + esc(entry.issued) + "</span>");
    }
    if (kind === "certifications" && entry.credentialId) {
      meta.push('<span class="badge">ID: ' + esc(entry.credentialId) + "</span>");
    }
    const subject = entry.subjectId && typeof window.getSubjectName === "function"
      ? window.getSubjectName(entry.subjectId) : "";
    if (subject) meta.push('<span class="badge">' + esc(subject) + "</span>");

    const link = safeLink(entry.link);
    const tags = {
      learned: "LEARNED",
      toLearn: "TO LEARN",
      handsOn: "HANDS-ON",
      certifications: "CERTIFICATION"
    };
    const tag = tags[kind] || "SKILL";
    const linkLabels = {
      handsOn: "View project",
      certifications: "Verify"
    };

    return '<article class="card skill-card skill-kind-' + esc(kind) +
      '" role="listitem" style="--i:' + index + '">' +
      '<div class="card-top"><span class="exp-tag">' + tag + "</span>" +
      (entry.category ? '<span class="badge">' + esc(entry.category) + "</span>" : "") + "</div>" +
      "<h3>" + esc(entry.name || "Untitled skill") + "</h3>" +
      (entry.notes ? '<p class="desc">' + esc(entry.notes) + "</p>" : "") +
      (meta.length ? '<div class="card-meta">' + meta.join("") + "</div>" : "") +
      (link
        ? '<div class="card-actions"><a class="btn btn-primary" href="' + esc(link) +
          '" target="_blank" rel="noopener noreferrer">' +
          esc(linkLabels[kind] || "View link") + "</a></div>"
        : "") +
      '<div class="card-actions adm-ui">' +
      (kind === "toLearn"
        ? '<button class="btn btn-ghost" type="button" data-skill-learned="' + esc(entry.id) + '"><span class="icon-host" data-icon="check"></span> Mark learned</button>'
        : "") +
      '<button class="btn btn-ghost" type="button" data-skill-edit="' + esc(entry.id) + '"><span class="icon-host" data-icon="pencil"></span> Edit</button>' +
      '<button class="btn btn-adm-danger" type="button" data-skill-del="' + esc(entry.id) + '"><span class="icon-host" data-icon="trash"></span> Delete</button>' +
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
    renderSection("handsOn", "handsOnGrid", "handsOnEmpty");
    renderSection("certifications", "certsGrid", "certsEmpty");
    renderSection("learned", "learnedGrid", "learnedEmpty");
    renderSection("toLearn", "toLearnGrid", "toLearnEmpty");
    const skills = readSkills();
    const handsOnCount = $("#handsOnCount");
    if (handsOnCount) {
      handsOnCount.textContent = skills.handsOn.length +
        (skills.handsOn.length === 1 ? " entry" : " entries");
    }
    const certsCount = $("#certsCount");
    if (certsCount) {
      certsCount.textContent = skills.certifications.length +
        (skills.certifications.length === 1 ? " entry" : " entries");
    }
  }

  /* ---------------- start ---------------- */
  function start() {
    initCommon("skills");
    render();

    /* Static buttons bound once (same pattern as projects.html), so
       re-rendering can never swallow a click. */
    const handsOnBtn = $("#skillAddHandsOnBtn");
    if (handsOnBtn) handsOnBtn.addEventListener("click", () => addSkill("handsOn"));
    const certsBtn = $("#skillAddCertsBtn");
    if (certsBtn) certsBtn.addEventListener("click", () => addSkill("certifications"));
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
