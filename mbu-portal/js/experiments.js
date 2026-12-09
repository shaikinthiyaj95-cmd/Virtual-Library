/* =====================================================================
   experiments.js  -  Experiments page: search, experiment cards,
   Add Experiment modal, localStorage (moved from the dashboard).
   ===================================================================== */
(function () {
  initCommon("experiments");

  const grid = $("#grid");
  const empty = $("#empty");
  const input = $("#searchInput");
  const clearBtn = $("#clearSearch");
  const countEl = $("#resultCount");

  /* Subject-oriented: experiments belong to one subject, so nothing
     is listed until a subject has actually been chosen (via the gate
     below, the Subjects page, or the sidebar subject block). */
  let subjectId = (typeof getExplicitSubjectId === "function")
    ? getExplicitSubjectId() : resolveSubjectId();
  let subject = subjectId ? getSubjectById(subjectId) : null;
  let subjectLabel = subject ? subject.name : "";
  const gate = $("#subjectGate");
  const gateSubjects = $("#gateSubjects");
  const searchPanel = $("#searchPanel");
  const listSection = $("#expListSection");

  function renderGate() {
    if (!gateSubjects) return;
    const list = (typeof getSubjects === "function") ? getSubjects() : [];
    gateSubjects.innerHTML = list.map((s) => `
      <a class="res-tile" data-nav href="${esc(withSubject("experiments.html", s.id))}"
         data-gate-subject="${esc(s.id)}" aria-label="View experiments for ${esc(s.name)}">
        <span class="icon-host" data-icon="layers" aria-hidden="true"></span>
        <strong>${esc(s.name)}</strong>
        <small>Select to view its experiments</small>
      </a>`).join("");
    gateSubjects.querySelectorAll("[data-gate-subject]").forEach((a) => {
      a.addEventListener("click", () => setSelectedSubject(a.getAttribute("data-gate-subject")));
    });
  }

  function applyGate() {
    const gated = !subjectId;
    if (gate) gate.hidden = !gated;
    if (searchPanel) searchPanel.hidden = gated;
    if (listSection) listSection.hidden = gated;
    if (gated) renderGate();
    return gated;
  }

  /* ---------- Search ---------- */
  function searchText(e) {
    return [
      e.id, Number(e.id), "experiment " + Number(e.id), e.name, e.description,
      e.dataset ? e.dataset.name : "", (e.tools || []).join(" "), e.topic || "",
      e.subExperiments.map((s) => s.id + " " + s.name).join(" ")
    ].join(" ").toLowerCase();
  }

  function filterExperiments(query) {
    const all = getAllExperiments(subjectId);
    const q = query.trim().toLowerCase();
    if (!q) return all;

    /* "6", "06", "experiment 6", "6a" -> match by number */
    const m = q.match(/^(?:exp(?:eriment)?\s*)?0*(\d+)\s*([a-g])?$/);
    if (m) return all.filter((e) => Number(e.id) === Number(m[1]));

    const tokens = q.split(/\s+/);
    return all.filter((e) => {
      const text = searchText(e);
      return tokens.every((t) => text.includes(t));
    });
  }

  /* ---------- Cards ---------- */
  function cardHtml(e, i, animClass) {
    const num = Number(e.id);
    const perma = subjectId ? "&subject=" + encodeURIComponent(subjectId) : "";
    const chips = e.subExperiments.map((s) =>
      `<a class="chip" data-nav href="subexperiment.html?experiment=${encodeURIComponent(e.id)}&sub=${encodeURIComponent(s.id)}${perma}"
          aria-label="Sub-experiment ${esc(subLabel(s))}: ${esc(s.name)}" title="${esc(subLabel(s))}: ${esc(s.name)}">${esc(s.letter)}</a>`
    ).join("");
    const extra = e.custom
      ? `<span class="badge">Custom</span><button class="remove-btn" type="button" data-remove="${esc(e.id)}" aria-label="Remove experiment ${esc(e.id)}">Remove</button>`
      : "";
    return `
      <article class="card ${animClass}" style="--i:${i}" data-id="${esc(e.id)}">
        <div class="card-top"><span class="exp-tag">EXPERIMENT ${pad2(num)}</span><span>${extra}</span></div>
        <h3>${esc(e.name)}</h3>
        <p class="desc">${esc(e.description)}</p>
        <div class="chips" role="group" aria-label="Sub-experiments">${chips}</div>
        <div class="card-actions">
          <a class="btn btn-primary" data-nav href="experiment.html?id=${encodeURIComponent(e.id)}${perma}">Overview</a>
          <a class="btn btn-ghost" data-nav href="experiment.html?id=${encodeURIComponent(e.id)}${perma}#subexperiments">Sub Experiments</a>
        </div>
      </article>`;
  }

  /* Experiments are split into their subject's modules by concept;
     anything without a matching module lands in "Other experiments". */
  function groupedHtml(list, animClass) {
    const modules = (typeof getModules === "function") ? getModules(subjectId) : [];
    const known = {};
    modules.forEach((m) => { known[String(m.id)] = m; });
    const groups = {};
    list.forEach((e) => {
      const key = (e.moduleId == null || e.moduleId === "") ? "_other" : String(e.moduleId);
      if (!groups[key]) groups[key] = [];
      groups[key].push(e);
    });
    let idx = 0;
    let html = "";
    function renderGroup(heading, items) {
      html += `<section class="exp-group" aria-label="${esc(heading)}">` +
        `<h3 class="exp-group-title">${esc(heading)} ` +
        `<span class="badge">${items.length} experiment${items.length === 1 ? "" : "s"}</span></h3>` +
        `<div class="grid">${items.map((e) => cardHtml(e, idx++, animClass)).join("")}</div>` +
        `</section>`;
    }
    modules.forEach((m) => {
      const items = groups[String(m.id)];
      if (items && items.length) {
        renderGroup("Module " + pad2(m.id) + " · " + m.title, items);
      }
    });
    const otherItems = list.filter((e) =>
      e.moduleId == null || e.moduleId === "" || !known[String(e.moduleId)]);
    if (otherItems.length) renderGroup("Other experiments", otherItems);
    return html;
  }

  let firstRender = true;
  function render() {
    if (!subjectId) return; /* gate is showing instead */
    const query = input.value;
    const list = filterExperiments(query);
    const total = getAllExperiments(subjectId).length;
    const animClass = firstRender ? "" : "pop";
    firstRender = false;

    grid.innerHTML = groupedHtml(list, animClass);
    empty.hidden = list.length > 0;
    clearBtn.hidden = !query;
    countEl.textContent = query.trim()
      ? `Showing ${list.length} of ${total} experiments`
      : `${total} experiment${total === 1 ? "" : "s"}${subjectLabel ? " in " + subjectLabel : ""}`;
  }

  input.addEventListener("input", render);
  clearBtn.addEventListener("click", () => { input.value = ""; render(); input.focus(); });

  /* Remove custom experiment */
  grid.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-remove]");
    if (!btn) return;
    const id = btn.dataset.remove;
    if (!confirm("Remove experiment " + id + " from this browser?")) return;
    const ok = window.MBUData && window.MBUData.removeCustomExperiment(id, subjectId);
    if (!ok) { showToast("Could not remove the experiment (storage is full or blocked)."); return; }
    render();
    showToast("Experiment removed");
  });

  /* ---------- Modal ---------- */
  const backdrop = $("#modalBackdrop");
  const form = $("#addForm");
  const errorEl = $("#formError");
  let lastFocus = null;

  function fillModuleOptions() {
    const sel = $("#fModule");
    if (!sel) return;
    const mods = (typeof getModules === "function") ? getModules(subjectId) : [];
    if (!mods.length) {
      sel.innerHTML = '<option value="">No modules in this subject yet</option>';
      return;
    }
    sel.innerHTML = mods.map((m) =>
      `<option value="${esc(m.id)}">Module ${pad2(m.id)} · ${esc(m.title)}</option>`
    ).join("");
  }

  function openModal() {
    fillModuleOptions();
    lastFocus = document.activeElement;
    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");
    errorEl.hidden = true;
    setTimeout(() => $("#fNumber").focus(), 50);
  }
  function closeModal() {
    backdrop.classList.remove("open");
    backdrop.setAttribute("aria-hidden", "true");
    if (lastFocus) lastFocus.focus();
  }

  $("#addBtn").addEventListener("click", openModal);
  $("#closeModal").addEventListener("click", closeModal);
  $("#cancelModal").addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });

  document.addEventListener("keydown", (e) => {
    if (!backdrop.classList.contains("open")) return;
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key === "Tab") {            /* keep focus inside the dialog */
      const items = $$("input, textarea, button", backdrop).filter((el) => !el.disabled && el.offsetParent !== null);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  function showError(msg) { errorEl.textContent = msg; errorEl.hidden = false; }
  function validUrl(value) {
    try { const u = new URL(value); return u.protocol === "http:" || u.protocol === "https:"; } catch (e) { return false; }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const num = parseInt($("#fNumber").value, 10);
    const name = $("#fName").value.trim();
    const description = $("#fDesc").value.trim();
    const youtube = $("#fYoutube").value.trim();
    const github = $("#fGithub").value.trim();
    const subNames = $("#fSubs").value.split(",").map((s) => s.trim()).filter(Boolean);

    if (!num || num < 1 || num > 99) return showError("Enter an experiment number between 1 and 99.");
    if (getAllExperiments(subjectId).some((x) => Number(x.id) === num)) return showError("Experiment " + pad2(num) + " already exists" + (subjectLabel ? " in " + subjectLabel : "") + ". Choose another number.");
    if (!name) return showError("Please enter the experiment name.");
    if (!description) return showError("Please enter a description.");
    if (youtube && !validUrl(youtube)) return showError("The YouTube URL must start with http:// or https://");
    if (github && !validUrl(github)) return showError("The GitHub URL must start with http:// or https://");
    if (subNames.length > 7) return showError("Please enter at most 7 sub-experiment names.");

    const moduleSelect = $("#fModule");
    const moduleId = (!moduleSelect || moduleSelect.value === "") ? "" : Number(moduleSelect.value);

    const ok = window.MBUData && window.MBUData.addCustomExperiment({
      id: pad2(num), moduleId, name, description, youtube, github, subNames, subjectId: subjectId
    });
    if (!ok) return showError("Could not save: the browser storage is full or blocked, or this number is already used.");

    form.reset();
    closeModal();
    input.value = "";
    render();
    showToast("Experiment " + pad2(num) + " added");
    const card = $(`.card[data-id="${pad2(num)}"]`);
    if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  /* ---------- Subject indicator + switcher in the page hero ---------- */
  (function mountHero() {
    if (!subjectId) return; /* gate first - switcher appears once chosen */
    const hero = document.querySelector(".page-hero");
    if (!hero) return;
    const holder = document.createElement("div");
    holder.className = "subject-holder";
    holder.id = "subjectHolder";
    hero.appendChild(holder);
    const eyebrow = hero.querySelector(".exp-tag");
    if (eyebrow && subjectLabel) eyebrow.textContent = "DIGITAL LIBRARY";
    mountSubjectSwitcher(holder, { href: "experiments.html", id: "subjectSwitcher" });
  })();

  if (!applyGate()) render();
})();
