/* =====================================================================
   transfer.js  -  Export / Import a complete portal bundle.

   Export writes one .zip:
     portal.json   the editable state (experiments, modules, projects ...)
     files/<id>    the raw bytes of every mbu-blob: upload referenced by
                   the state, so uploaded files are not lost when the
                   bundle is opened in another browser.

   Import accepts that .zip and the old JSON-only exports (metadata
   without uploaded bytes).  A v2 bundle restores the blobs first and
   rewrites the mbu-blob: references, then calls MBUData.setState().
   ===================================================================== */
window.MBUTransfer = (function () {
  "use strict";

  const FORMAT = "mbu-portal-bundle";
  const VERSION = 2;

  function collectBlobIds(state) {
    const seen = {};
    const json = JSON.stringify(state || {});
    const re = /mbu-blob:([A-Za-z0-9_-]+)/g;
    let m;
    while ((m = re.exec(json)) !== null) seen[m[1]] = true;
    /* Project files also carry the bare id in a "blobId" field; collect
       those too so a file whose URL was cleared still exports its bytes. */
    const reId = /"blobId"\s*:\s*"([A-Za-z0-9_-]+)"/g;
    while ((m = reId.exec(json)) !== null) seen[m[1]] = true;
    return Object.keys(seen);
  }

  /* Walk the imported state and point every stored reference at the new
     blob ids created by MBUFiles.putData().  Both "mbu-blob:<id>" URLs and
     the raw "blobId" fields used by project files are remapped. */
  function remapBlobIds(value, rewrites) {
    if (typeof value === "string") {
      if (value.indexOf("mbu-blob:") === 0) {
        const id = value.slice("mbu-blob:".length);
        if (rewrites[id]) return "mbu-blob:" + rewrites[id];
      }
      return value;
    }
    if (Array.isArray(value)) return value.map((item) => remapBlobIds(item, rewrites));
    if (value && typeof value === "object") {
      const out = {};
      Object.keys(value).forEach((key) => {
        const item = value[key];
        if (key === "blobId" && typeof item === "string" && rewrites[item]) out[key] = rewrites[item];
        else out[key] = remapBlobIds(item, rewrites);
      });
      return out;
    }
    return value;
  }

  function stamp() {
    const d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function blobBytes(blob) {
    if (!blob) return Promise.reject(new Error("missing blob"));
    if (typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsArrayBuffer(blob);
    });
  }

  async function exportBundle() {
    if (!window.MBUData) throw new Error("Data store is not ready");
    const state = window.MBUData.getState();
    const ids = collectBlobIds(state);
    const entries = [];
    const manifest = [];

    for (const id of ids) {
      try {
        const record = window.MBUFiles ? await window.MBUFiles.get(id) : null;
        if (!record || !record.blob) continue;
        entries.push({ name: "files/" + id, data: new Uint8Array(await blobBytes(record.blob)) });
        manifest.push({
          id: id,
          name: record.name || "file",
          type: record.type || "",
          size: record.size || 0
        });
      } catch (e) { /* IndexedDB unavailable or record deleted: metadata still exports */ }
    }

    const payload = Object.assign({}, state, {
      _bundle: { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString() },
      _files: manifest
    });
    entries.unshift({ name: "portal.json", data: JSON.stringify(payload) });

    const zip = await window.MBUZip.create(entries);
    download(zip, "digital-library-export-" + stamp() + ".zip");
    return { files: manifest.length };
  }

  function importJson(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON");
          if (!Array.isArray(parsed.experimentConfigs)) throw new Error("Missing experimentConfigs");
          if (parsed.contentVersion == null) parsed.contentVersion = 0;
          if (window.MBUData.setState(parsed) === false) throw new Error("Browser storage is full or blocked");
          resolve({ files: 0, legacy: true });
        } catch (e) {
          reject(e);
        }
      };
      reader.onerror = reject;
      reader.readAsText(file);
    });
  }

  async function isZip(file) {
    try {
      const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      return head[0] === 0x50 && head[1] === 0x4B && (head[2] === 0x03 || head[2] === 0x05);
    } catch (e) {
      return /\.zip$/i.test(file.name || "");
    }
  }

  async function importBundle(file) {
    if (!file) throw new Error("No file selected");
    if (!(await isZip(file))) return importJson(file);
    if (!window.MBUZip) throw new Error("Zip support did not load");

    const entries = await window.MBUZip.read(file);
    const portal = entries.find((e) => e.name === "portal.json");
    if (!portal) throw new Error("portal.json is missing from the bundle");

    const decoder = new TextDecoder("utf-8");
    let parsed = JSON.parse(decoder.decode(portal.data));
    if (!parsed || typeof parsed !== "object") throw new Error("Invalid portal.json");
    if (!Array.isArray(parsed.experimentConfigs)) throw new Error("portal.json has no experiments");

    const fileEntries = {};
    entries.forEach((e) => {
      if (e.name.indexOf("files/") === 0) fileEntries[e.name.slice(6)] = e;
    });
    const manifest = Array.isArray(parsed._files) ? parsed._files : [];
    const rewrites = {};
    let restored = 0;

    for (const item of manifest) {
      if (!item || !item.id || !fileEntries[item.id]) continue;
      if (!window.MBUFiles) throw new Error("This browser cannot store uploaded files");
      const rec = await window.MBUFiles.putData(
        fileEntries[item.id].data,
        item.name || item.id,
        item.type || ""
      );
      rewrites[item.id] = rec.id;
      restored++;
    }

    parsed = remapBlobIds(parsed, rewrites);
    delete parsed._bundle;
    delete parsed._files;

    if (window.MBUData.setState(parsed) === false) {
      throw new Error("Browser storage is full or blocked");
    }
    return { files: restored, legacy: false };
  }

  return {
    exportBundle,
    importBundle,
    collectBlobIds,
    FORMAT,
    VERSION
  };
})();
