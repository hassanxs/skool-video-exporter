importScripts("shared.js");

const { route, classroomRoute, matchesScanTask, playlist, loomVideo, ezyMp4, line } = skoolExport;
const operations = new Map();
const key = (tabId) => `skool-job-${tabId}`;

async function read(tabId) {
  return (await chrome.storage.session.get(key(tabId)))[key(tabId)];
}

function save(tabId, job) {
  return chrome.storage.session.set({ [key(tabId)]: job });
}

function serialize(tabId, operation) {
  const previous = operations.get(tabId) || Promise.resolve();
  const next = previous.catch(() => {}).then(operation);
  operations.set(tabId, next);
  const cleanup = () => {
    if (operations.get(tabId) === next) operations.delete(tabId);
  };
  next.then(cleanup, cleanup);
  return next;
}

function status(job) {
  if (!job) return null;
  const { state, platform, message, entries, notes, visited, planned, issues, withoutVideo, missingVideoCount = 0 } = job;
  return {
    state, platform, message, count: entries.length - missingVideoCount, missingVideoCount,
    noteCount: notes.length, visited, planned, issues, withoutVideo
  };
}

async function stop(tabId, job, message) {
  job.state = "stopped";
  job.message = message;
  await save(tabId, job);
  await chrome.tabs.sendMessage(tabId, { type: "cancel", id: job.id }).catch(() => {});
}

async function inject(tabId, job) {
  try {
    const parser = job.platform === "ezycourse" ? "ezycourse.js" : "classroom.js";
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["shared.js", "lesson-notes.js", "scan-runner.js", parser]
    });
    const reply = await chrome.tabs.sendMessage(tabId, {
      type: "scan",
      id: job.id,
      step: job.step,
      task: job.queue[0]
    }, { frameId: 0 });
    if (!reply?.accepted) throw new Error("Classroom script did not respond.");
  } catch {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab?.status !== "loading") {
      await stop(tabId, job, "Chrome couldn’t reach this classroom page. Reopen the extension to start again.");
    }
  }
}

async function advance(tabId, job, url) {
  const task = job.queue[0];
  if (!task) {
    job.state = "complete";
    job.message = job.entries.length || job.notes.length ? "Scan complete." : "Scan complete. Nothing to export.";
  } else {
    job.message = task.kind === "lesson" ? `Scanning ${task.title || "lesson"}…` :
      task.kind === "course" ? `Finding lessons${task.title ? ` in ${task.title}` : ""}…` : "Finding courses…";
  }
  await save(tabId, job);
  if (!task) return;
  if (matchesScanTask(url, task) && (!task.card || route(url)?.course === "")) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") await inject(tabId, job);
    return;
  }
  try {
    await chrome.tabs.update(tabId, { url: task.url });
  } catch {
    await stop(tabId, job, "Chrome couldn’t open the next classroom page.");
  }
}

async function result(tabId, job, update, current) {
  const task = job.queue.shift();
  job.step += 1;
  if (task.kind === "lesson") job.visited += 1;
  if (update.withoutVideo) job.withoutVideo += 1;
  for (const issue of update.issues || []) {
    const message = line(issue);
    if (message) job.issues.push(message);
  }
  const sources = new Map();
  for (const entry of update.entries || []) {
    const stream = job.platform === "ezycourse" ? ezyMp4(entry.url) : playlist(entry.url) || loomVideo(entry.url);
    const title = line(entry.title);
    if (stream && title) sources.set(stream.key, { url: stream.url, title });
  }
  job.entries.push(...sources.values());
  if (job.platform === "ezycourse" && task.lessonType === "video" && !sources.size) {
    const issue = line(update.videoIssue) || "The 720p MP4 could not be verified.";
    job.entries.push({ title: task.title, issue });
    job.missingVideoCount = (job.missingVideoCount || 0) + 1;
  }
  if (update.note?.title && typeof update.note.markdown === "string") {
    job.notes.push({ title: line(update.note.title), markdown: update.note.markdown });
  }
  const tasks = (update.tasks || []).filter((next) => {
    const target = classroomRoute(next.url);
    return target?.classroom === job.classroom &&
      target.platform === (job.platform || "skool") &&
      (task.kind === "index" && next.kind === "course" ||
       task.kind === "course" && next.kind === "lesson" && target.course === classroomRoute(current)?.course);
  });
  job.planned += tasks.filter((next) => next.kind === "lesson").length;
  job.queue.unshift(...tasks);
  await advance(tabId, job, current);
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const fromPopup = sender.url === chrome.runtime.getURL("popup.html");
  if (!fromPopup && (sender.frameId !== 0 || !classroomRoute(sender.url))) return;
  const tabId = fromPopup ? message.tabId : sender.tab?.id;
  if (!Number.isInteger(tabId)) return;

  serialize(tabId, async () => {
    let job = await read(tabId);
    if (fromPopup) {
      if (message.type === "status") return status(job);
      if (message.type === "export") return job?.entries || [];
      if (message.type === "exportNotes") return job?.notes || [];
      if (message.type === "stop" && job?.state === "running") {
        await stop(tabId, job, "Scan stopped. Captured results are ready to export.");
      }
      if (message.type === "start" && job?.state !== "running") {
        const tab = await chrome.tabs.get(tabId);
        const current = classroomRoute(tab.url);
        if (!current) throw new Error("Open a Skool Classroom or an EzyCourse course in this tab.");
        job = {
          id: crypto.randomUUID(), step: 0, state: "running", classroom: current.classroom,
          platform: current.platform,
          queue: [{ kind: current.course ? "course" : "index", url: current.url, platform: current.platform }],
          message: "", entries: [], notes: [], issues: [], visited: 0, planned: 0, withoutVideo: 0
        };
        await advance(tabId, job, tab.url);
      }
      return status(job);
    }
    if (job?.state !== "running" || job.id !== message.id || job.step !== message.step) return false;
    const tab = await chrome.tabs.get(tabId);
    if (!matchesScanTask(tab.url, job.queue[0])) {
      await stop(tabId, job, "The classroom moved to an unexpected page. Captured URLs are ready to export.");
      return false;
    }
    if (message.type === "result") await result(tabId, job, message, tab.url);
    if (message.type === "progress" && job.message !== message.message) {
      job.message = line(message.message);
      await save(tabId, job);
    }
    return true;
  }).then((value) => respond({ value }), (error) => respond({ error: error.message }));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status !== "complete") return;
  serialize(tabId, async () => {
    const job = await read(tabId);
    if (job?.state !== "running") return;
    const tab = await chrome.tabs.get(tabId);
    if (tab.status !== "complete") return;
    const current = classroomRoute(tab.url);
    const task = job.queue[0];
    if (matchesScanTask(tab.url, task)) {
      await inject(tabId, job);
    } else if (current?.classroom === job.classroom) {
      await stop(tabId, job, "The classroom moved to an unexpected page. Captured URLs are ready to export.");
    } else {
      await stop(tabId, job, "The tab left the classroom or Chrome lost access. Captured URLs are ready to export.");
    }
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId) => {
  serialize(tabId, () => chrome.storage.session.remove(key(tabId))).catch(() => {});
});
