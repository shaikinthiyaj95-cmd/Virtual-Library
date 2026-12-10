/* =====================================================================
   zip.js  -  Tiny, dependency-free ZIP reader/writer.

   Used by the portal's Export / Import so uploaded files (which live as
   blobs in IndexedDB, not in localStorage) travel with the JSON.  The
   writer stores entries uncompressed (method 0), which keeps it short,
   fast and readable by every unzip tool.  The reader also accepts
   deflated entries through the browser's DecompressionStream, so a
   re-zipped bundle still imports.

   No CDN or build step: works from file:// like the rest of the site.
   ===================================================================== */
window.MBUZip = (function () {
  "use strict";

  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (typeof data === "string") return new TextEncoder().encode(data);
    if (data && typeof data.arrayBuffer === "function") return data.arrayBuffer().then(toBytes);
    throw new Error("Unsupported ZIP entry data");
  }

  function dosDateTime(value) {
    const d = value instanceof Date ? value : new Date();
    const year = Math.max(1980, d.getFullYear());
    return {
      time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31),
      date: (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31)
    };
  }

  async function create(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const encoder = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const stamp = dosDateTime(new Date());

    for (const entry of list) {
      const name = String(entry.name || "file").replace(/\\/g, "/");
      const nameBytes = encoder.encode(name);
      const data = await toBytes(entry.data);
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);          /* version needed */
      lv.setUint16(6, 0x0800, true);      /* UTF-8 names */
      lv.setUint16(8, 0, true);           /* stored */
      lv.setUint16(10, stamp.time, true);
      lv.setUint16(12, stamp.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);          /* version made by */
      cv.setUint16(6, 20, true);          /* version needed */
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, stamp.time, true);
      cv.setUint16(14, stamp.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);          /* extra */
      cv.setUint16(32, 0, true);          /* comment */
      cv.setUint16(34, 0, true);          /* disk */
      cv.setUint16(36, 0, true);          /* internal attrs */
      cv.setUint32(38, 0, true);          /* external attrs */
      cv.setUint32(42, offset, true);     /* local header offset */
      cd.set(nameBytes, 46);

      parts.push(local, data);
      central.push(cd);
      offset += local.length + data.length;
    }

    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, list.length, true);
    ev.setUint16(10, list.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob(parts.concat(central, [end]), { type: "application/zip" });
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("This browser cannot read compressed zip entries; use an uncompressed bundle.");
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function read(input) {
    const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 22) throw new Error("Not a zip file");
    const view = new DataView(buffer);
    const decoder = new TextDecoder("utf-8");

    let eocd = -1;
    const stop = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= stop; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("Not a zip file");

    const count = view.getUint16(eocd + 10, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    if (count > 5000) throw new Error("Zip has too many entries");
    if (cdOffset < 0 || cdOffset >= bytes.length) throw new Error("Broken zip directory");

    const out = [];
    let p = cdOffset;
    let total = 0;
    for (let i = 0; i < count; i++) {
      if (view.getUint32(p, true) !== 0x02014b50) throw new Error("Broken zip entry");
      const method = view.getUint16(p + 10, true);
      const compSize = view.getUint32(p + 20, true);
      const uncompSize = view.getUint32(p + 24, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const name = decoder.decode(bytes.slice(p + 46, p + 46 + nameLen));

      if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Broken zip header");
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      total += uncompSize;
      if (total > 250 * 1024 * 1024) throw new Error("Zip is too large to import");

      const raw = bytes.slice(start, start + compSize);
      let data;
      if (method === 0) data = raw;
      else if (method === 8) data = await inflateRaw(raw);
      else throw new Error("Unsupported zip compression method " + method);

      out.push({ name, data, size: uncompSize });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  return { create, read, crc32 };
})();
