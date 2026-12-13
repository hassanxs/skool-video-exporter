(() => {
  const fileEncoder = new TextEncoder();

  function noteFiles(notes) {
    const names = new Set();
    return notes.map(({ title, markdown }) => {
      let stem = Array.from(title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")).slice(0, 120).join("").replace(/[. ]+$/, "").trim();
      if (!stem) stem = "Untitled lesson";
      if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(stem)) stem = `_${stem}`;
      let name = `${stem}.md`;
      for (let suffix = 2; names.has(name.toLowerCase()); suffix++) name = `${stem} (${suffix}).md`;
      names.add(name.toLowerCase());
      return { name, markdown };
    });
  }

  function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipFiles(files, type = "application/zip") {
    const local = [];
    const directory = [];
    let offset = 0;
    let directoryLength = 0;
    for (const file of files) {
      const name = fileEncoder.encode(file.name);
      const data = fileEncoder.encode(file.text);
      const crc = crc32(data);

      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(6, 0x800, true);
      header.setUint16(12, 33, true);
      header.setUint32(14, crc, true);
      header.setUint32(18, data.length, true);
      header.setUint32(22, data.length, true);
      header.setUint16(26, name.length, true);
      local.push(header.buffer, name, data);

      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      // Most of the file header repeats in the central directory.
      new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4, 26));
      entry.setUint16(4, 20, true);
      entry.setUint32(42, offset, true);
      directory.push(entry.buffer, name);
      offset += header.byteLength + name.length + data.length;
      directoryLength += entry.byteLength + name.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directoryLength, true);
    end.setUint32(16, offset, true);
    return new Blob([...local, ...directory, end.buffer], { type });
  }

  function markdownDownload(notes, prefix = "skool") {
    const files = noteFiles(notes);
    if (files.length === 1) {
      const [{ name, markdown }] = files;
      return { name, blob: new Blob([markdown], { type: "text/markdown;charset=utf-8" }) };
    }
    const archive = files.map(({ name, markdown }) => ({ name, text: markdown }));
    return { name: `${prefix}-lesson-notes.zip`, blob: zipFiles(archive) };
  }

  globalThis.markdownDownload = markdownDownload;
  globalThis.zipFiles = zipFiles;
})();
