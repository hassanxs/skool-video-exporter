(() => {
  if (globalThis.ezyClassroomLoaded) return;
  globalThis.ezyClassroomLoaded = true;

  const { matchesScanTask, ezyBunnyPlayers, ezyMp4Candidates, line } = skoolExport;
  const libraryOrigins = new Map();
  const curriculumSelector = '[aria-label="Course watch curriculum"]';
  const chapterSelector = '[aria-label^="Chapter "]';
  const rowSelector = '[aria-label^="Lesson "]';
  const nameSelector = '[aria-label="Lesson name"]';
  const typeSelector = '[aria-label="Lesson type label"]';
  const activeSelector = '[aria-label="Lesson is playing"], [aria-current="true"], [aria-current="page"]';
  const content = () => document.querySelector('[aria-label="Course watch content right"] :is(main, [role="main"])') ||
    document.querySelector('[aria-label="Course watch content right"]');
  const heading = () => content()?.querySelector('h1, h2, h3, [role="heading"]');
  const label = (element) => line(element?.textContent);
  const lessonId = (row) => /^Lesson (\d+)$/.exec(row.getAttribute("aria-label"))?.[1];

  async function waitFor(read, signal, timeout = 7000) {
    const deadline = performance.now() + timeout;
    while (!signal.aborted) {
      const value = read();
      if (value) return value;
      if (performance.now() >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return null;
  }

  function isLocked(row) {
    return row.matches('[disabled], [aria-disabled="true"]') ||
      Boolean(row.querySelector('[aria-label="Lesson locked" i], [aria-label="Lesson lock" i], [aria-label="Locked" i]'));
  }

  async function planLessons(task, signal) {
    libraryOrigins.clear();
    const sidebar = document.querySelector('[aria-label="Course watch sidebar"]');
    const courseTab = sidebar?.querySelector('[role="tab"][id$="-tab-content"]');
    if (courseTab?.getAttribute("aria-selected") === "false") courseTab.click();
    const curriculum = await waitFor(() => {
      const section = document.querySelector(curriculumSelector);
      return section?.querySelector(chapterSelector) && section;
    }, signal);
    if (!curriculum) return { issues: ["EzyCourse — the course curriculum did not load"] };

    // Some course layouts keep closed chapters mounted. Open chapters only when their rows are absent.
    for (const chapter of curriculum.querySelectorAll(chapterSelector)) {
      if (!/^Chapter \d+$/.test(chapter.getAttribute("aria-label")) || signal.aborted) continue;
      if ([...chapter.querySelectorAll(rowSelector)].some(lessonId)) continue;
      const control = chapter.querySelector('[aria-expanded="false"], [aria-label="Chapter name"]');
      if (!control) continue;
      control.click();
      await waitFor(() => [...chapter.querySelectorAll(rowSelector)].some(lessonId), signal, 1200);
    }

    const tasks = new Map();
    const locked = new Set();
    for (const row of curriculum.querySelectorAll(rowSelector)) {
      const id = lessonId(row);
      const title = label(row.querySelector(nameSelector));
      if (!id || !title) continue;
      const lessonType = label(row.querySelector(typeSelector)).toLowerCase();
      const lockedLesson = isLocked(row);
      if (lockedLesson && lessonType !== "video") {
        locked.add(`${title} — lesson is locked`);
        continue;
      }
      const url = new URL(task.url);
      url.searchParams.set("lesson_id", id);
      tasks.set(id, {
        kind: "lesson", platform: task.platform, url: url.href, lessonId: id,
        title, lessonType, locked: lockedLesson
      });
    }
    const issues = [...locked];
    if (!tasks.size && !issues.length) issues.push("EzyCourse — no lessons were found in the curriculum");
    return { tasks: [...tasks.values()], issues };
  }

  function playerFrame() {
    return content()?.querySelector('iframe[src*=".mediadelivery.net/embed/"]');
  }

  function videoFailure(title, reason) {
    return { videoIssue: reason, issues: [`${title} — ${reason}`] };
  }

  async function captureMp4(task, signal, readLessonPlayer) {
    const issue = (reason) => videoFailure(task.title, reason);
    let html;
    try {
      const response = await fetch(task.url, {
        credentials: "same-origin", mode: "same-origin",
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
      });
      if (!response.ok || !matchesScanTask(response.url, task) ||
          new URL(response.url).searchParams.get("lesson_id") !== task.lessonId) {
        return issue("The lecture source did not load.");
      }
      html = await response.text();
    } catch {
      return issue("The lecture source could not be read.");
    }

    const captions = ezyMp4Candidates(html);
    const players = ezyBunnyPlayers(html);
    let player = players.length === 1 ? players[0] : null;
    if (!player && (captions.length !== 1 || !libraryOrigins.size)) {
      player = await readLessonPlayer(captions.length === 1 ? captions[0].id : "");
    }

    const matches = player ? captions.filter(({ id }) => id === player.id) : captions;
    if (matches.length > 1) return issue("The lecture source did not identify a single Bunny CDN URL.");
    let url = matches[0]?.url;
    if (player && url) {
      const origin = new URL(url).origin;
      const known = libraryOrigins.get(player.library);
      libraryOrigins.set(player.library, known === undefined || known === origin ? origin : null);
    }
    if (!url && player) {
      const origin = libraryOrigins.get(player.library);
      if (origin) url = `${origin}/${player.id}/play_720p.mp4`;
    }
    if (!url) return issue("No Bunny CDN URL could be matched to the lecture.");

    try {
      const response = await fetch(url, {
        method: "HEAD", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
      });
      if (!response.ok) return issue(`The Bunny CDN returned HTTP ${response.status} for the 720p MP4.`);
      if (!/^video\/mp4\b/i.test(response.headers.get("Content-Type") || "")) {
        return issue("The Bunny CDN response was not an MP4 file.");
      }
    } catch {
      return issue("The 720p MP4 request failed or timed out.");
    }
    return { entries: [{ url, title: task.title }] };
  }

  async function captureLesson(task, signal) {
    if (task.locked && task.lessonType === "video") return videoFailure(task.title, "The lesson is locked.");
    if (task.lessonType !== "video" && task.lessonType !== "text") return { withoutVideo: true };
    const findRow = () => document.querySelector(`${curriculumSelector} [aria-label="Lesson ${task.lessonId}"]`);
    const open = () => {
      const row = findRow();
      const atLesson = new URL(location.href).searchParams.get("lesson_id") === task.lessonId;
      return label(heading()) === task.title && (atLesson || row?.matches(activeSelector) || row?.querySelector(activeSelector));
    };
    const openLesson = () => {
      if (open()) return true;
      const row = findRow();
      if (!row || isLocked(row)) return false;
      (row.querySelector(nameSelector) || row).click();
      return true;
    };
    if (task.lessonType === "video") {
      return captureMp4(task, signal, async (expectedId) => {
        const previous = open() ? "" : playerFrame()?.src;
        if (!openLesson()) return null;
        return waitFor(() => {
          const src = playerFrame()?.src;
          if (!open() || !src || (!expectedId && src === previous)) return null;
          const [player] = ezyBunnyPlayers(src);
          return player && (!expectedId || player.id === expectedId) && player;
        }, signal);
      });
    }

    if (!openLesson() || !await waitFor(open, signal)) return { issues: [`${task.title} — lesson did not open`] };
    const note = await waitFor(() => {
      const bodies = content()?.querySelectorAll('.ProseMirror, .ql-editor, [contenteditable="false"]');
      return bodies?.length && collectLessonNote(task.title, bodies);
    }, signal);
    return note ? { note } : { issues: [`${task.title} — the text lesson body did not load`] };
  }

  registerClassroomScanner({ course: planLessons, lesson: captureLesson });
})();
