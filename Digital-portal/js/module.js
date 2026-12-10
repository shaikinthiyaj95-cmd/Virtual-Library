/* =====================================================================
   module.js  -  Module details page (module.html?id=1)

   One reusable renderer: every module is described by data in
   data.js (moduleConfigs) and rendered by this component, including
   topics, concepts, notes, diagrams, PDF study material and links.
   ===================================================================== */
(function () {
  initCommon("modules");

  const app = $("#app");
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const explicitSubjectId = params.get("subject");
  const hasExplicitValidSubject = Boolean(explicitSubjectId && getSubjectById(explicitSubjectId));
  let subjectId = resolveSubjectId();

  let MODULES = getModules(subjectId);
  let moduleIndex = MODULES.findIndex((m) => String(m.id) === String(id));

  /* Legacy links without ?subject: fall back to any subject that owns
     this module id, then remember that subject. */
  if (moduleIndex < 0 && !hasExplicitValidSubject) {
    const all = getModules("");
    const hit = all.find((m) => String(m.id) === String(id));
    if (hit) {
      subjectId = hit.subjectId;
      setSelectedSubject(subjectId);
      MODULES = getModules(subjectId);
      moduleIndex = MODULES.findIndex((m) => String(m.id) === String(id));
    }
  }

  const subject = getSubjectById(subjectId);
  const subjectLabel = subject ? subject.name : "";
  const listHref = withSubject("modules.html", subjectId);

  /* ---------------- invalid module id ---------------- */
  if (moduleIndex < 0) {
    document.title = "Module not found | Digital Library";
    app.innerHTML = `
      <div class="empty">
        <div class="empty-icon" data-icon="alert-triangle" aria-hidden="true"></div>
        <h3>Module not found</h3>
        <p>The module you opened does not exist${subjectLabel ? " in " + esc(subjectLabel) : ""}.
           It may have been renamed or the link is incomplete.</p>
        <p style="margin-top:16px"><a class="btn btn-primary" data-nav href="${esc(listHref)}">Back to modules</a></p>
      </div>`;
    return;
  }

  const mod = MODULES[moduleIndex];
  const label = "MODULE " + pad2(mod.id);
  document.title = "Module " + pad2(mod.id) + " | " + mod.title;

  /* ---------------- Daily notes (dated, per topic) ---------------- */
  const dailyNotes = (Array.isArray(mod.dailyNotes) ? mod.dailyNotes : [])
    .filter((n) => n && typeof n === "object");
  function todayISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function fmtBytes(bytes) {
    let n = Number(bytes) || 0;
    if (n < 1024) return n + " B";
    const units = ["KB", "MB", "GB"];
    let i = 0;
    n = n / 1024;
    while (n >= 1024 && i < units.length - 1) { n = n / 1024; i++; }
    return n.toFixed(1) + " " + units[i];
  }
  function prettyDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return String(iso || "Undated");
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.toLocaleDateString(undefined,
      { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function dailyNotesHtml() {
    if (!dailyNotes.length) {
      return `<div class="empty"><div class="empty-icon" data-icon="file-text" aria-hidden="true"></div>` +
        `<h3>No daily notes yet</h3>` +
        `<p class="muted">Turn on Edit Mode and add what happened in today's class, against the topic you covered.</p></div>`;
    }
    const sorted = dailyNotes.slice().sort((a, b) =>
      String(b.date || "").localeCompare(String(a.date || "")) ||
      String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const groups = [];
    sorted.forEach((note) => {
      const key = note.date || "";
      const group = groups.find((g) => g.date === key);
      if (group) group.items.push(note);
      else groups.push({ date: key, items: [note] });
    });
    return groups.map((group) => {
      const entries = group.items.map((note) => `
        <div class="daily-note" data-note-id="${esc(note.id)}">
          <div class="daily-note-head">
            ${note.topic ? `<span class="badge">${esc(note.topic)}</span>` : ""}
            <span class="adm-ui daily-note-actions">
              <button class="btn btn-ghost" type="button" data-dn-edit="${esc(note.id)}"><span class="icon-host" data-icon="pencil"></span> Edit</button>
              <button class="btn btn-adm-danger" type="button" data-dn-del="${esc(note.id)}"><span class="icon-host" data-icon="trash"></span> Delete</button>
            </span>
          </div>
          <p>${esc(note.text || "")}</p>
          ${note.file && note.file.url
            ? `<button class="btn btn-ghost daily-note-file" type="button" data-dn-file="${esc(note.file.url)}" data-dn-filename="${esc(note.file.name || "file")}" data-dn-filetype="${esc(note.file.type || "")}"><span class="icon-host" data-icon="file"></span> ${esc(note.file.name || "file")}${note.file.size ? " · " + fmtBytes(note.file.size) : ""}</button>`
            : ""}
        </div>`).join("");
      return `<h3 class="daily-note-date"><span class="icon-host" data-icon="calendar"></span> ${esc(prettyDate(group.date))}</h3>${entries}`;
    }).join("");
  }
  const topicOptions = [`<option value="">General</option>`].concat(
    mod.topics.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`)).join("");

  /* ---------------- sections (numbered like the experiment page) ---------------- */
  let sectionNo = 0;
  const nextNo = () => ++sectionNo;

  const overviewPanel = `
    <section class="panel" id="overview">
      <h2><span class="num">${nextNo()}</span>Overview</h2>
      <p>${esc(mod.overview)}</p>
    </section>`;

  const topicsPanel = mod.topics.length
    ? `
    <section class="panel" id="topics">
      <h2><span class="num">${nextNo()}</span>Topics</h2>
      <ol class="proc">
        ${mod.topics
          .map((topic, i) => `<li><span class="step-no">${pad2(i + 1)}</span><span>${esc(topic)}</span></li>`)
          .join("")}
      </ol>
    </section>`
    : "";

  const conceptsPanel = mod.concepts.length
    ? `
    <section class="panel" id="concepts">
      <h2><span class="num">${nextNo()}</span>Important Concepts</h2>
      <div class="sub-grid">
        ${mod.concepts
          .map((concept) => `<div class="sub-card"><strong>${esc(concept.title)}</strong><span>${esc(concept.text)}</span></div>`)
          .join("")}
      </div>
    </section>`
    : "";

  const imagesPanel = mod.images.length
    ? `
    <section class="panel" id="diagrams">
      <h2><span class="num">${nextNo()}</span>Diagrams</h2>
      ${mod.images
        .map(
          (image) => `
        <figure class="module-figure">
          <img src="${esc(image.src)}" alt="${esc(image.caption || mod.title)}" loading="lazy"
               onerror="this.closest('figure').classList.add('missing')">
          <figcaption>${esc(image.caption || "")}</figcaption>
        </figure>`
        )
        .join("")}
    </section>`
    : "";

  const notesPanel = mod.notes.length
    ? `
    <section class="panel" id="notes">
      <h2><span class="num">${nextNo()}</span>Notes</h2>
      <ul class="note-list">
        ${mod.notes.map((note) => `<li>${esc(note)}</li>`).join("")}
      </ul>
    </section>`
    : "";

  const dailyNotesPanel = `
    <section class="panel" id="daily-notes">
      <h2><span class="num">${nextNo()}</span>Daily Notes${dailyNotes.length ? ` <span class="badge">${dailyNotes.length}</span>` : ""}</h2>
      <p class="muted">What actually happened in class, day by day, tied to the topic covered that day.</p>
      ${dailyNotesHtml()}
      <form id="dailyNoteForm" class="daily-note-form adm-ui" novalidate>
        <input type="hidden" id="dnId" value="">
        <div class="field-row">
          <div class="field">
            <label for="dnDate">Date</label>
            <input id="dnDate" type="date" value="${todayISO()}">
          </div>
          <div class="field grow">
            <label for="dnTopic">Topic covered</label>
            <select id="dnTopic">${topicOptions}</select>
          </div>
        </div>
        <div class="field">
          <label for="dnText">What happened in class?</label>
          <textarea id="dnText" rows="3" placeholder="e.g. Finished standardization and scaling; students practised StandardScaler on the dataset. Doubts about leakage came up - revise tomorrow."></textarea>
        </div>
        <div class="field">
          <label for="dnFile">Attach scanned notes (PDF or document, optional)</label>
          <input id="dnFile" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">
          <div class="dn-file-row">
            <span id="dnFileName" class="muted"></span>
            <button class="btn btn-ghost" id="dnClearFile" type="button" hidden><span class="icon-host" data-icon="x"></span> Clear file</button>
            <span id="dnExistingFile" hidden><span class="icon-host" data-icon="file"></span> <span id="dnExistingName"></span>
              <button class="btn btn-ghost" id="dnRemoveFile" type="button"><span class="icon-host" data-icon="x"></span> Remove attachment</button></span>
          </div>
        </div>
        <p class="form-error" id="dnError" role="alert" hidden></p>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="dnCancel" type="button" hidden>Cancel edit</button>
          <button class="btn btn-primary" id="dnSubmit" type="submit">+ Add day note</button>
        </div>
      </form>
    </section>`;

  /* ---------------- PDF study material ---------------- */
  const pdfNo = nextNo();
  const pdfUrl = (typeof safeUrl === "function") ? safeUrl(mod.pdf, "src") : (mod.pdf || "");
  const pdfPanel = pdfUrl
    ? `
    <section class="panel" id="study-material">
      <h2><span class="num">${pdfNo}</span>Study Material</h2>
      <div class="pdf-wrap" id="pdfWrap">
        <iframe class="pdf-frame" id="pdfFrame" src="${esc(pdfUrl)}"
                sandbox="allow-same-origin" referrerpolicy="no-referrer"
                title="${esc(mod.pdfName || mod.title + " study material")}" loading="lazy"></iframe>
      </div>
      <div class="pdf-actions">
        <a class="btn btn-primary" href="${esc(pdfUrl)}" target="_blank" rel="noopener noreferrer">Open PDF</a>
        <a class="btn btn-ghost" href="${esc(pdfUrl)}" download="${esc(mod.pdfName || "module-" + mod.id + ".pdf")}">Download PDF</a>
      </div>
    </section>`
    : `
    <section class="panel" id="study-material">
      <h2><span class="num">${pdfNo}</span>Study Material</h2>
      <div class="empty">
        <div class="empty-icon" data-icon="file-text" aria-hidden="true"></div>
        <h3>No study material yet</h3>
        <p>The PDF for this module has not been added. Add it at <code>assets/pdfs/</code> and set <code>pdf</code> in js/data.js.</p>
      </div>
    </section>`;

  const resourcesPanel = mod.resources.length
    ? `
    <section class="panel" id="resources">
      <h2><span class="num">${nextNo()}</span>Additional Resources</h2>
      <div class="res-grid">
        ${mod.resources
          .map(
            (resource) => `
          <a class="res-tile" href="${esc(resource.url)}" target="_blank" rel="noopener">
            <span class="icon-host" data-icon="link" aria-hidden="true"></span><strong>${esc(resource.label)}</strong><small>${esc(resource.desc)}</small>
          </a>`
          )
          .join("")}
      </div>
    </section>`
    : "";

  /* ---------------- previous / next module ---------------- */
  function moduleNav(position) {
    const previous = MODULES[moduleIndex - 1];
    const next = MODULES[moduleIndex + 1];
    return `
      <div class="subnav" role="navigation" aria-label="Module navigation ${position}">
        ${
          previous
            ? `<a class="btn btn-ghost" data-nav href="${withSubject("module.html?id=" + encodeURIComponent(previous.id), subjectId)}">← Module ${pad2(previous.id)}</a>`
            : `<a class="btn btn-ghost" data-nav href="${esc(listHref)}">← All modules</a>`
        }
        <span class="subnav-label">${label}</span>
        ${
          next
            ? `<a class="btn btn-ghost" data-nav href="${withSubject("module.html?id=" + encodeURIComponent(next.id), subjectId)}">Module ${pad2(next.id)} →</a>`
            : `<a class="btn btn-ghost" data-nav href="${esc(listHref)}">All modules →</a>`
        }
      </div>`;
  }

  /* ---------------- render ---------------- */
  app.innerHTML = `
    <a class="back-link" data-nav href="${esc(listHref)}">← All modules</a>

    <section class="page-hero" aria-labelledby="moduleTitle">
      <span class="exp-tag">${label}${subjectLabel ? " · " + esc(subjectLabel) : ""}</span>
      <h1 id="moduleTitle">${esc(mod.title)}</h1>
      <p class="hero-lead">${esc(mod.summary)}</p>
      <div class="subject-holder" id="subjectHolder"></div>
    </section>

    ${moduleNav("top")}

    ${overviewPanel}
    ${topicsPanel}
    ${conceptsPanel}
    ${imagesPanel}
    ${notesPanel}
    ${dailyNotesPanel}
    ${pdfPanel}
    ${resourcesPanel}

    ${moduleNav("bottom")}`;

  /* Report a missing PDF without hiding the Open / Download buttons.
     (The check is skipped when the page is opened straight from disk,
     where the browser cannot answer HEAD requests.) */
  if (mod.pdf && /^https?:/i.test(location.protocol)) {
    fetch(mod.pdf, { method: "HEAD", cache: "no-store" })
      .then((response) => {
        if (response.ok) return;
        document.getElementById("pdfWrap").innerHTML = `
          <div class="empty">
            <div class="empty-icon" data-icon="alert-triangle" aria-hidden="true"></div>
            <h3>PDF not found</h3>
            <p>The study material for this module could not be loaded. It may have been moved or renamed.</p>
          </div>`;
      })
      .catch(() => { /* cannot verify - keep the preview */ });
  }

  /* ---------------- Daily notes: add / edit / delete ----------------
     The form and the per-note buttons carry .adm-ui, so they appear
     only in Edit Mode. Saving reuses MBUAdmin.updateConfigs (the same
     store the admin enhancers use), then reloads to re-render. */
  const dnForm = document.getElementById("dailyNoteForm");
  if (dnForm) {
    const dnId = document.getElementById("dnId");
    const dnDate = document.getElementById("dnDate");
    const dnTopic = document.getElementById("dnTopic");
    const dnText = document.getElementById("dnText");
    const dnError = document.getElementById("dnError");
    const dnSubmit = document.getElementById("dnSubmit");
    const dnCancel = document.getElementById("dnCancel");
    const dnFile = document.getElementById("dnFile");
    const dnFileName = document.getElementById("dnFileName");
    const dnClearFile = document.getElementById("dnClearFile");
    const dnExistingFile = document.getElementById("dnExistingFile");
    const dnExistingName = document.getElementById("dnExistingName");
    const dnRemoveFile = document.getElementById("dnRemoveFile");
    /* Attachment state: a freshly picked file, the file already saved
       on the note being edited, and whether that file was removed. */
    let pendingFile = null;
    let existingFile = null;
    let removeExisting = false;

    function refreshFileUI() {
      dnFileName.textContent = pendingFile
        ? (pendingFile.name + " — ready to upload") : "";
      dnClearFile.hidden = !pendingFile;
      const showExisting = !!existingFile && !removeExisting && !pendingFile;
      dnExistingFile.hidden = !showExisting;
      if (showExisting) dnExistingName.textContent = existingFile.name || "file";
    }
    dnFile.addEventListener("change", () => {
      const f = dnFile.files && dnFile.files[0];
      if (f && f.size > 25 * 1024 * 1024) {
        dnError.textContent = "That file is over 25 MB - please compress the scan and try again.";
        dnError.hidden = false;
        dnFile.value = "";
        pendingFile = null;
        refreshFileUI();
        return;
      }
      pendingFile = f || null;
      dnError.hidden = true;
      refreshFileUI();
    });
    dnClearFile.addEventListener("click", () => {
      pendingFile = null;
      dnFile.value = "";
      refreshFileUI();
    });
    dnRemoveFile.addEventListener("click", () => {
      removeExisting = true;
      refreshFileUI();
    });

    function findModCfg(list) {
      return list.find((c) => String(c.id) === String(mod.id) &&
        String(c.subjectId || "") === String(mod.subjectId || ""));
    }
    function resetDnForm() {
      dnId.value = "";
      dnText.value = "";
      dnDate.value = todayISO();
      dnTopic.value = "";
      pendingFile = null;
      existingFile = null;
      removeExisting = false;
      dnFile.value = "";
      refreshFileUI();
      dnError.hidden = true;
      dnSubmit.textContent = "+ Add day note";
      dnCancel.hidden = true;
    }
    function fileBlobId(f) {
      return (f && f.url && f.url.indexOf("mbu-blob:") === 0)
        ? f.url.slice("mbu-blob:".length) : ((f && f.id) || "");
    }
    function saveDailyNote(entry) {
      return window.MBUAdmin.updateConfigs("moduleConfigs", (list) => {
        const c = findModCfg(list);
        if (!c) return;
        if (!Array.isArray(c.dailyNotes)) c.dailyNotes = [];
        const idx = c.dailyNotes.findIndex((n) => String(n.id) === String(entry.id));
        if (idx >= 0) c.dailyNotes[idx] = entry;
        else c.dailyNotes.push(entry);
      });
    }

    dnForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const text = dnText.value.trim();
      const hasFile = !!pendingFile || (!!existingFile && !removeExisting);
      if (!text && !hasFile) {
        dnError.textContent = "Write what happened in class, or attach the scanned notes.";
        dnError.hidden = false;
        dnText.focus();
        return;
      }
      if (pendingFile && !window.MBUFiles) {
        dnError.textContent = "Uploads are unavailable in this browser (IndexedDB is blocked).";
        dnError.hidden = false;
        return;
      }
      const editingId = dnId.value;
      const existing = editingId
        ? dailyNotes.find((n) => String(n.id) === String(editingId)) : null;
      /* Upload a newly picked file first; if the save then fails the
         blob is removed again below so no orphan upload is left. */
      let fileEntry = (!removeExisting && existingFile) ? existingFile : null;
      let uploadedId = "";
      if (pendingFile) {
        try {
          const rec = await window.MBUFiles.put(pendingFile);
          uploadedId = rec.id;
          fileEntry = {
            id: rec.id,
            name: rec.name || pendingFile.name || "file",
            type: rec.type || pendingFile.type || "",
            size: rec.size || pendingFile.size || 0,
            url: rec.url
          };
        } catch (e) {
          dnError.textContent = "Could not store the attached file in this browser.";
          dnError.hidden = false;
          return;
        }
      }
      const entry = {
        id: editingId || ("note-" + Date.now().toString(36) + "-" +
          Math.random().toString(36).slice(2, 7)),
        date: dnDate.value || todayISO(),
        topic: dnTopic.value || "",
        text: text,
        file: fileEntry,
        createdAt: (existing && existing.createdAt) || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      if (!saveDailyNote(entry)) {
        if (uploadedId && window.MBUFiles) window.MBUFiles.remove(uploadedId);
        window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
        return;
      }
      /* Replaced or removed attachment: delete the old blob. */
      if (existingFile && window.MBUFiles && (uploadedId || removeExisting)) {
        window.MBUFiles.remove(fileBlobId(existingFile));
      }
      window.MBUAdmin.toast(editingId ? "Daily note updated" : "Daily note added");
      window.MBUAdmin.reloadKeepScroll();
    });

    dnCancel.addEventListener("click", resetDnForm);

    document.querySelectorAll("[data-dn-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const note = dailyNotes.find((n) =>
          String(n.id) === String(btn.getAttribute("data-dn-edit")));
        if (!note) return;
        dnId.value = note.id;
        dnDate.value = note.date || todayISO();
        dnText.value = note.text || "";
        if (note.topic && ![...dnTopic.options].some((o) => o.value === note.topic)) {
          const opt = document.createElement("option");
          opt.value = note.topic;
          opt.textContent = note.topic;
          dnTopic.appendChild(opt);
        }
        dnTopic.value = note.topic || "";
        existingFile = (note.file && note.file.url) ? note.file : null;
        pendingFile = null;
        removeExisting = false;
        dnFile.value = "";
        refreshFileUI();
        dnSubmit.textContent = "Save changes";
        dnCancel.hidden = false;
        dnError.hidden = true;
        dnForm.scrollIntoView({ behavior: "smooth", block: "center" });
        dnText.focus();
      });
    });

    document.querySelectorAll("[data-dn-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const note = dailyNotes.find((n) =>
          String(n.id) === String(btn.getAttribute("data-dn-del")));
        if (!note || !window.MBUAdmin) return;
        window.MBUAdmin.confirm(
          "Delete this daily note" +
          (note.date ? " from " + prettyDate(note.date) : "") +
          "? This cannot be undone.",
          { okLabel: "Delete", title: "Delete daily note" }
        ).then((ok) => {
          if (!ok) return;
          const done = window.MBUAdmin.updateConfigs("moduleConfigs", (list) => {
            const c = findModCfg(list);
            if (!c || !Array.isArray(c.dailyNotes)) return;
            c.dailyNotes = c.dailyNotes.filter((n) => String(n.id) !== String(note.id));
          });
          if (done) {
            if (note.file && window.MBUFiles) {
              window.MBUFiles.remove(fileBlobId(note.file));
            }
            window.MBUAdmin.toast("Daily note deleted");
            window.MBUAdmin.reloadKeepScroll();
          }
        });
      });
    });

    /* Attachment buttons open the shared file viewer (its wrapper
       resolves mbu-blob: uploads); fall back to a direct download.
       The stored MIME type must be passed along: the viewer's kind
       detection reads file.type first, and a blob: URL on its own
       has no usable extension. */
    document.querySelectorAll("[data-dn-file]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.getAttribute("data-dn-filename") || "file";
        const url = btn.getAttribute("data-dn-file") || "";
        const type = btn.getAttribute("data-dn-filetype") || "";
        if (!url) return;
        const ext = (name.split(".").pop() || "").toLowerCase();
        const previewable = /^(pdf|jpe?g|png|gif|webp|svg|bmp)$/.test(ext) ||
          /pdf|image/.test(type);
        if (previewable && typeof window.openFileViewer === "function") {
          window.openFileViewer({ name: name, url: url, type: type || ext });
          return;
        }
        if (window.MBUFiles) {
          window.MBUFiles.resolve(url).then((real) => {
            const a = document.createElement("a");
            a.href = real;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
          }).catch(() => window.MBUAdmin.toast(
            "That attachment is no longer stored in this browser."));
        }
      });
    });
  }

  /* subject indicator / switcher (switching goes to the modules list) */
  mountSubjectSwitcher(document.getElementById("subjectHolder"), { href: "modules.html" });
})();
