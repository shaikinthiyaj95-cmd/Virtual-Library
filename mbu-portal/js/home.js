/* =====================================================================
   home.js  -  Dashboard page (index.html) only: landing-page welcome stats,
   "your journey" counts, featured experiments and subject tiles.
   The student ID card / suggestions live on dashboard.html (index.js).
   ===================================================================== */
(function () {
  initCommon("dashboard");

  const $ = (sel) => document.querySelector(sel);

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value);
  }
  function state() {
    return (window.MBUData && window.MBUData.getState) ? window.MBUData.getState() : {};
  }
  function count(value) {
    return Array.isArray(value) ? value.length : 0;
  }
  function pageUrl(url, subjectId) {
    return (typeof withSubject === "function") ? withSubject(url, subjectId) : url;
  }

  function renderCounts(s) {
    const subjects = (typeof getSubjects === "function") ? getSubjects()
      : (Array.isArray(s.subjects) ? s.subjects : []);
    const sid = (typeof resolveSubjectId === "function") ? resolveSubjectId() : "";
    const modules = (Array.isArray(s.moduleConfigs) ? s.moduleConfigs : [])
      .filter((m) => !sid || m.subjectId === sid).length;
    const experiments = (typeof getAllExperiments === "function") ? getAllExperiments() : [];

    setText("homeStatSubjects", subjects.length);
    setText("homeStatModules", modules);
    setText("homeStatExp", experiments.length);
    setText("homeStatSub",
      experiments.reduce((n, e) => n + ((e.subExperiments || []).length), 0));

    const skills = (s.skills && typeof s.skills === "object") ? s.skills : {};
    const learned = count(skills.learned);
    const toLearn = count(skills.toLearn);
    const hacks = count(s.hackathons);
    const projects = count(s.projects);
    const careers = count(s.careers);

    setText("homeJourneySkills", learned);
    setText("homeJourneyToLearn", toLearn);
    setText("homeJourneyHack", hacks);
    setText("homeJourneyProjects", projects);
    setText("homeJourneyCareers", careers);

    /* "More of your library" tiles were removed from Home; the counts
       live in the hero journey panel above. */
  }

  function featuredCard(e, i) {
    const num = Number(e.id);
    const chips = (e.subExperiments || []).map((sub) =>
      `<a class="chip" data-nav href="${esc(pageUrl(
        "subexperiment.html?experiment=" + encodeURIComponent(e.id) +
        "&sub=" + encodeURIComponent(sub.id)))}"
          aria-label="Sub-experiment ${esc(sub.letter)}: ${esc(sub.name)}" title="${esc(sub.letter)}: ${esc(sub.name)}">${esc(sub.letter)}</a>`
    ).join("");
    return `
      <article class="card" style="--i:${i}" role="listitem">
        <div class="card-top"><span class="exp-tag">EXPERIMENT ${pad2(num)}</span></div>
        <h3>${esc(e.name)}</h3>
        <p class="desc">${esc(e.description || "")}</p>
        <div class="chips" role="group" aria-label="Sub-experiments">${chips}</div>
        <div class="card-actions">
          <a class="btn btn-primary" data-nav href="${esc(pageUrl("experiment.html?id=" + encodeURIComponent(e.id)))}">Overview</a>
          <a class="btn btn-ghost" data-nav href="${esc(pageUrl("experiment.html?id=" + encodeURIComponent(e.id) + "#subexperiments"))}">Sub Experiments</a>
        </div>
      </article>`;
  }

  function renderFeatured() {
    const grid = $("#homeExpGrid");
    if (!grid || typeof getAllExperiments !== "function") return;
    const list = getAllExperiments().slice(0, 3);
    grid.innerHTML = list.map(featuredCard).join("");
  }

  function renderSubjects(s) {
    const grid = $("#homeSubjectGrid");
    if (!grid) return;
    const subjects = (typeof getSubjects === "function") ? getSubjects()
      : (Array.isArray(s.subjects) ? s.subjects : []);
    const mods = Array.isArray(s.moduleConfigs) ? s.moduleConfigs : [];
    const exps = Array.isArray(s.experimentConfigs) ? s.experimentConfigs : [];
    grid.innerHTML = subjects.map((subject) => {
      const m = mods.filter((x) => x.subjectId === subject.id).length;
      const e = exps.filter((x) => x.subjectId === subject.id).length;
      return `<a class="res-tile" data-nav href="${esc(pageUrl("modules.html", subject.id))}"
          aria-label="Open ${esc(subject.name)} modules">
        <span class="icon-host" data-icon="layers" aria-hidden="true"></span>
        <strong>${esc(subject.name)}</strong>
        <small>${m} module(s) · ${e} experiment(s)</small>
      </a>`;
    }).join("");
  }

  function render() {
    const s = state();
    renderCounts(s);
    renderFeatured();
    renderSubjects(s);
  }

  render();
  window.addEventListener("mbu:data-changed", render);
})();
