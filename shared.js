(() => {
  function route(value, base) {
    if (!value) return null;
    try {
      const url = new URL(value, base);
      if (url.protocol !== "https:" || !/(^|\.)skool\.com$/i.test(url.hostname)) return null;
      const path = url.pathname.replace(/\/+$/, "");
      const match = /^(\/[^/]+\/classroom)(?:\/([^/]+)(?:\/([^/]+))?)?$/.exec(path);
      if (!match) return null;
      const [, classroom, course = "", lessonPath = ""] = match;
      const moduleId = url.searchParams.get("md") || "";
      const lesson = moduleId || lessonPath;
      const canonical = new URL(path, url.origin);
      if (moduleId) canonical.searchParams.set("md", moduleId);
      return { classroom: url.origin + classroom, course, lesson, url: canonical.href };
    } catch {
      return null;
    }
  }

  function matchesTask(value, task) {
    const actual = route(value);
    const target = route(task.url);
    if (!actual || !target || actual.classroom !== target.classroom) return false;
    if (task.card) return true;
    if (actual.course !== target.course) return false;
    return task.kind !== "lesson" || task.click || actual.lesson === target.lesson;
  }

  function playlist(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password ||
          !["stream.video.skool.com", "stream.mux.com"].includes(url.hostname) ||
          !url.pathname.toLowerCase().endsWith(".m3u8")) return null;
      return { url: url.href, key: url.origin + url.pathname };
    } catch {
      return null;
    }
  }

  function loomVideo(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      const match = /^\/(?:embed|share)\/([a-f\d]{32})\/?$/i.exec(url.pathname);
      if (url.protocol !== "https:" || url.username || url.password ||
          !["loom.com", "www.loom.com"].includes(url.hostname) || !match) return null;
      return { url: url.href, key: `loom:${match[1].toLowerCase()}` };
    } catch {
      return null;
    }
  }

  const line = (value) => String(value || "").replace(/\s+/g, " ").trim();

  globalThis.skoolExport = { route, matchesTask, playlist, loomVideo, line };
})();
