/* =====================================================================
   projects.js  -  Projects page.

   The list starts EMPTY by design: projects are added in Edit Mode by
   uploading a whole project folder.  Storage reuses the existing
   MBUData store (localStorage key "mbu-portal-data-v1", key "projects"),
   so projects travel with the normal Export / Import / Reset controls and
   nothing new is introduced into the persistence layer.

   A folder is picked with <input webkitdirectory>.  File bytes are kept
   in IndexedDB (js/file-store.js) so a real project folder does not fill
   the ~5 MB localStorage quota; the snapshot only keeps path / size /
   blob-id metadata.  Files above the per-file or per-project budget are
   listed by name without their bytes.
   ===================================================================== */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (v) => window.esc(String(v == null ? "" : v));

  /* Uploaded bytes live in IndexedDB (file-store.js); localStorage keeps
     only the small project/file metadata.  This is what keeps a folder of
     real code from filling the ~5 MB localStorage quota. */
  const MAX_STORED_FILE = 8 * 1024 * 1024;    /* per file */
  const MAX_STORED_TOTAL = 40 * 1024 * 1024;  /* per project */

  /* ---------------- storage helpers ---------------- */
  function readProjects() {
    if (!window.MBUData) return [];
    const list = window.MBUData.getState().projects;
    return Array.isArray(list) ? list : [];
  }
  function writeProjects(list) {
    if (!window.MBUData) return false;
    return window.MBUData.setState({ projects: list }) !== false;
  }
  function subjectId() {
    return typeof window.resolveSubjectId === "function" ? window.resolveSubjectId() : "";
  }

  /* ---------------- formatting ---------------- */
  function fmtSize(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + " B";
    const units = ["KB", "MB", "GB"];
    let v = n / 1024, i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return v.toFixed(1) + " " + units[i];
  }
  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: "numeric", month: "short", day: "numeric"
      });
    } catch (e) { return ""; }
  }
  function newId() {
    return "prj-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 7);
  }

  /* ---------------- folder upload ---------------- */
  function relPath(file) {
    const raw = file.webkitRelativePath || file.name || "";
    const parts = String(raw).split("/");
    return parts.length > 1 ? parts.slice(1).join("/") : raw;
  }
  async function readEntry(file, budget) {
    const meta = {
      path: relPath(file),
      name: file.name,
      size: file.size || 0,
      type: file.type || "",
      stored: false,
      blobId: "",
      url: ""
    };
    if (!window.MBUFiles || typeof window.MBUFiles.put !== "function") {
      meta.skipped = "unavailable";
      return meta;
    }
    if (meta.size > MAX_STORED_FILE || meta.size > budget.left) {
      meta.skipped = "large";
      return meta;
    }
    try {
      const rec = await window.MBUFiles.put(file);
      meta.stored = true;
      meta.blobId = rec.id;
      meta.url = rec.url;
      budget.left -= meta.size;
    } catch (e) {
      meta.skipped = "error";
    }
    return meta;
  }

  /* Opens the OS file explorer in FOLDER-SELECT mode so the user can pick
     a whole project directory (including its sub-folders).
     The input is attached to the document before .click() - some browsers
     ignore a click on a detached element - and is removed once the
     dialog settles.  Resolves with the selected File entries, or null when
     the user cancels (Chrome fires "cancel"; the timeout is the fallback
     for browsers that do not). */
  function pickFolder() {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.setAttribute("webkitdirectory", "");
      input.setAttribute("directory", "");
      input.webkitdirectory = true;
      input.dir = "";
      input.setAttribute("aria-hidden", "true");
      input.style.cssText =
        "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;";
      document.body.appendChild(input);

      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        input.remove();
        resolve(value);
      };
      input.addEventListener("change", () => done(Array.from(input.files || [])));
      input.addEventListener("cancel", () => done(null));
      const timer = setTimeout(() => done(null), 5 * 60 * 1000);
      input.click();
    });
  }

  /* Reads a picked folder and shapes it into the stored file list. */
  async function readFolder(files) {
    const entries = [];
    const budget = { left: MAX_STORED_TOTAL };
    for (const file of files) entries.push(await readEntry(file, budget));
    entries.sort((a, b) => a.path.localeCompare(b.path));
    const skipped = entries.filter((e) => e.skipped).length;
    return { entries, skipped };
  }

  /* Older builds stored text files inline in localStorage.  Move that text
     into IndexedDB once, then drop it from the snapshot. */
  async function migrateInlineProjects() {
    if (!window.MBUFiles || typeof window.MBUFiles.putData !== "function") return;
    const list = readProjects();
    let changed = false;
    for (const project of list) {
      if (!project || !Array.isArray(project.files)) continue;
      for (const file of project.files) {
        if (!file || typeof file.text !== "string" || !file.text) continue;
        try {
          const rec = await window.MBUFiles.putData(
            file.text,
            file.name || file.path || "file",
            file.type || "text/plain"
          );
          file.stored = true;
          file.blobId = rec.id;
          file.url = rec.url;
          delete file.text;
          delete file.binary;
          changed = true;
        } catch (e) { /* keep the inline text if IndexedDB is unavailable */ }
      }
    }
    if (changed) writeProjects(list);
  }

  function folderNameFrom(files) {
    const first = files[0];
    const raw = (first && (first.webkitRelativePath || "")) || "";
    const top = String(raw).split("/")[0];
    return top || "Project folder";
  }

  /* ---------------- add / edit actions (Edit Mode only) ---------------- */
  /* Guards against a second dialog while a folder is being read. */
  let folderBusy = false;
  function setFolderBusy(on) {
    folderBusy = on;
    const btn = $("#projAddBtn");
    if (btn) {
      btn.disabled = on;
      btn.setAttribute("aria-busy", on ? "true" : "false");
    }
  }

  async function addProject() {
    if (folderBusy) return;
    setFolderBusy(true);
    try {
      const files = await pickFolder();
      if (!files || !files.length) { window.MBUAdmin.toast("No folder selected."); return; }

      const folder = folderNameFrom(files);
      const { entries, skipped } = await readFolder(files);
      const total = entries.reduce((sum, e) => sum + e.size, 0);

      const values = await window.MBUAdmin.prompt("Add project", [
        {
          key: "name", label: "Project name", required: true,
          value: folder, placeholder: "e.g. Sales Forecasting"
        },
        {
          key: "description", label: "Description", type: "textarea",
          value: "", placeholder: "What does this project do?"
        }
      ], { okLabel: "Save project" });
      if (!values) return;

      const list = readProjects();
      list.unshift({
        id: newId(),
        name: String(values.name || folder).trim() || folder,
        description: String(values.description || "").trim(),
        folder: folder,
        subjectId: subjectId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        fileCount: entries.length,
        totalSize: total,
        files: entries
      });

      if (!writeProjects(list)) {
        window.MBUAdmin.toast("Could not save: browser storage is full or blocked.");
        return;
      }
      render();
      window.MBUAdmin.toast("" + entries.length + " file(s) added");
      if (skipped) {
        window.MBUAdmin.toast(skipped + " large file(s) listed by name only (storage limit).");
      }
    } finally {
      setFolderBusy(false);
    }
  }

  async function editProject(id) {
    const list = readProjects();
    const idx = list.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const project = list[idx];

    const values = await window.MBUAdmin.prompt("Edit project", [
      {
        key: "name", label: "Project name", required: true,
        value: project.name, placeholder: "e.g. Sales Forecasting"
      },
      {
        key: "description", label: "Description", type: "textarea",
        value: project.description || "", placeholder: "What does this project do?"
      }
    ], { okLabel: "Save changes" });
    if (!values) return;

    project.name = String(values.name || project.name).trim() || project.name;
    project.description = String(values.description || "").trim();
    project.updatedAt = new Date().toISOString();
    list[idx] = project;
    if (!writeProjects(list)) { window.MBUAdmin.toast("Could not save: storage is full or blocked."); return; }
    render();
    window.MBUAdmin.toast("Project updated");
  }

  async function replaceFolder(id) {
    if (folderBusy) return;
    setFolderBusy(true);
    try {
      const list = readProjects();
      const idx = list.findIndex((p) => p.id === id);
      if (idx < 0) return;
      const files = await pickFolder();
      if (!files || !files.length) { window.MBUAdmin.toast("No folder selected."); return; }

      const oldIds = (Array.isArray(list[idx].files) ? list[idx].files : [])
        .map((f) => f && f.blobId).filter(Boolean);
      const { entries, skipped } = await readFolder(files);
      list[idx].folder = folderNameFrom(files);
      list[idx].files = entries;
      list[idx].fileCount = entries.length;
      list[idx].totalSize = entries.reduce((sum, e) => sum + e.size, 0);
      list[idx].updatedAt = new Date().toISOString();
      if (!writeProjects(list)) { window.MBUAdmin.toast("Could not save: storage is full or blocked."); return; }
      if (window.MBUFiles && oldIds.length) window.MBUFiles.removeMany(oldIds);
      render();
      window.MBUAdmin.toast("Folder replaced (" + entries.length + " files)");
      if (skipped) window.MBUAdmin.toast(skipped + " large file(s) listed by name only (storage limit).");
    } finally {
      setFolderBusy(false);
    }
  }

  async function deleteProject(id) {
    const list = readProjects();
    const project = list.find((p) => p.id === id);
    if (!project) return;
    const ok = await window.MBUAdmin.confirm(
      'Delete "' + project.name + '" and its ' + (project.fileCount || 0) +
      " file(s)? This cannot be undone.",
      { okLabel: "Delete project", title: "Delete project" }
    );
    if (!ok) return;
    const oldIds = (Array.isArray(project.files) ? project.files : [])
      .map((f) => f && f.blobId).filter(Boolean);
    const next = list.filter((p) => p.id !== id);
    if (!writeProjects(next)) { window.MBUAdmin.toast("Could not save: storage is full or blocked."); return; }
    if (window.MBUFiles && oldIds.length) window.MBUFiles.removeMany(oldIds);
    render();
    window.MBUAdmin.toast("Project deleted");
  }

  /* ---------------- rendering ---------------- */
  function fileListHtml(project) {
    const files = Array.isArray(project.files) ? project.files : [];
    if (!files.length) return "";
    const items = files.map((f) => {
      const size = f.size ? fmtSize(f.size) : "";
      const stored = Boolean(f.stored && f.blobId);
      const label = f.path || f.name || "file";
      const name = stored
        ? '<button class="proj-file-name proj-file-link" type="button" data-prj-file="' +
          esc(f.blobId) + '" data-prj-name="' + esc(f.name || label) + '">' + esc(label) + "</button>"
        : '<span class="proj-file-name">' + esc(label) + "</span>";
      return '<li class="proj-file">' + name +
        '<span class="proj-file-meta">' + esc(size ? (stored ? size : size + " · not stored") : "not stored") +
        "</span></li>";
    }).join("");
    return '<details class="proj-files"><summary>Browse ' +
      files.length + " file" + (files.length === 1 ? "" : "s") + "</summary>" +
      '<ul class="proj-file-list">' + items + "</ul></details>";
  }

  function openStoredFile(id, name) {
    if (!window.MBUFiles || !id) return;
    window.MBUFiles.resolve(window.MBUFiles.PREFIX + id)
      .then((url) => {
        const a = document.createElement("a");
        a.href = url;
        a.download = name || "file";
        document.body.appendChild(a);
        a.click();
        a.remove();
      })
      .catch(() => window.MBUAdmin.toast("That file is no longer stored in this browser."));
  }

  function cardHtml(project, index) {
    const count = project.fileCount || (project.files || []).length || 0;
    const size = project.totalSize || (project.files || []).reduce((s, f) => s + (f.size || 0), 0);
    const meta = [];
    if (project.folder) meta.push('<span class="badge"><span class="icon-host" data-icon="folder"></span> ' + esc(project.folder) + "</span>");
    meta.push('<span class="badge">' + count + " file" + (count === 1 ? "" : "s") + "</span>");
    meta.push('<span class="badge">' + esc(fmtSize(size)) + "</span>");
    if (project.createdAt) meta.push('<span class="badge">Added ' + esc(fmtDate(project.createdAt)) + "</span>");
    const subject = project.subjectId && typeof window.getSubjectName === "function"
      ? window.getSubjectName(project.subjectId) : "";
    if (subject) meta.push('<span class="badge">' + esc(subject) + "</span>");

    return '<article class="card proj-card" role="listitem" style="--i:' + index + '">' +
      '<div class="card-top"><span class="exp-tag">PROJECT</span>' +
      '<span class="badge">' + esc(project.folder || "Project") + "</span></div>" +
      "<h3>" + esc(project.name) + "</h3>" +
      (project.description ? '<p class="desc">' + esc(project.description) + "</p>" : "") +
      '<div class="card-meta">' + meta.join("") + "</div>" +
      fileListHtml(project) +
      '<div class="card-actions adm-ui">' +
      '<button class="btn btn-ghost" type="button" data-prj-edit="' + esc(project.id) + '"><span class="icon-host" data-icon="pencil"></span> Edit</button>' +
      '<button class="btn btn-ghost" type="button" data-prj-folder="' + esc(project.id) + '"><span class="icon-host" data-icon="upload"></span> Replace folder</button>' +
      '<button class="btn btn-adm-danger" type="button" data-prj-del="' + esc(project.id) + '"><span class="icon-host" data-icon="trash"></span> Delete</button>' +
      "</div></article>";
  }

  function render() {
    const grid = $("#projGrid");
    const empty = $("#projEmpty");
    if (!grid) return;
    const list = readProjects();

    grid.innerHTML = list.map(cardHtml).join("");
    if (empty) empty.style.display = list.length ? "none" : "";
    grid.style.display = list.length ? "" : "none";

    /* NOTE: the "Add project" button lives in projects.html and is bound
       once in start().  It used to be rebuilt here on every render, but
       that meant the admin MutationObserver could replace the element
       between mousedown and mouseup - the click was lost and the folder
       picker never opened.  Keeping it static makes the button reliable. */

    grid.querySelectorAll("[data-prj-file]").forEach((btn) => {
      btn.addEventListener("click", () => openStoredFile(btn.dataset.prjFile, btn.dataset.prjName));
    });
    grid.querySelectorAll("[data-prj-edit]").forEach((btn) => {
      btn.addEventListener("click", () => editProject(btn.dataset.prjEdit));
    });
    grid.querySelectorAll("[data-prj-folder]").forEach((btn) => {
      btn.addEventListener("click", () => replaceFolder(btn.dataset.prjFolder));
    });
    grid.querySelectorAll("[data-prj-del]").forEach((btn) => {
      btn.addEventListener("click", () => deleteProject(btn.dataset.prjDel));
    });
  }

  /* ---------------- start ---------------- */
  async function start() {
    initCommon("projects");
    await migrateInlineProjects();
    render();

    /* Bind the static Add button exactly once.  Edit-Mode visibility is
       handled purely by CSS (.adm-ui), so we must NOT register render()
       as an admin enhancer: that made the MutationObserver re-render the
       page every ~180 ms and swallow real clicks on the upload button. */
    const addBtn = $("#projAddBtn");
    if (addBtn) addBtn.addEventListener("click", addProject);

    window.addEventListener("mbu:data-changed", render);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();