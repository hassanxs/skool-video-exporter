const start = document.querySelector("#start");
const stop = document.querySelector("#stop");
const download = document.querySelector("#download");
const downloadNotes = document.querySelector("#download-notes");
const statusText = document.querySelector("#status");
const counts = document.querySelector("#counts");
const issues = document.querySelector("#issues");
const issuesLabel = document.querySelector("#issues-label");
const issuesList = document.querySelector("#issues-list");
let tab;
let busy = false;
let lastState = null;
let lastIssues = "";

async function request(type) {
  const reply = await chrome.runtime.sendMessage({ type, tabId: tab.id });
  if (reply?.error) throw new Error(reply.error);
  return reply?.value;
}

function render(state) {
  const wasComplete = lastState?.state === "complete";
  lastState = state;
  const classroom = skoolExport.classroomRoute(tab?.url);
  const running = state?.state === "running";
  start.hidden = running;
  start.disabled = !classroom || busy;
  stop.hidden = !running;
  stop.disabled = busy;
  download.disabled = !(state?.count || state?.missingVideoCount) || busy;
  download.textContent = (state?.platform || classroom?.platform) === "ezycourse" ? "Download Excel" : "Download .txt";
  downloadNotes.disabled = !state?.noteCount || busy;
  statusText.textContent = state?.message || (classroom?.platform === "ezycourse" ?
    "Scan the open EzyCourse course." : classroom ?
      "Scan the open course, or all available courses from the Classroom tab." :
      "Open a Skool Classroom or an EzyCourse course to scan.");
  counts.hidden = !state;
  if (state) {
    const scanned = running && state.planned ? `${state.visited} of ${state.planned}` : state.visited;
    counts.textContent = `${state.count} videos · ${state.noteCount} Markdown ${state.noteCount === 1 ? "note" : "notes"} · ${scanned} lessons scanned` +
      (state.missingVideoCount ? ` · ${state.missingVideoCount} videos without an MP4` : "") +
      (state.withoutVideo ? ` · ${state.withoutVideo} without an export` : "");
  }
  const messages = state?.issues || [];
  issues.hidden = !messages.length;
  if (messages.length && state.state === "complete" && !state.count && !state.noteCount && !wasComplete) {
    issues.open = true;
  }
  issuesLabel.textContent = `${messages.length} scan ${messages.length === 1 ? "note" : "notes"}`;
  const serialized = JSON.stringify(messages);
  if (lastIssues !== serialized) {
    lastIssues = serialized;
    issuesList.replaceChildren(...messages.map((message) => {
      const row = document.createElement("li");
      row.textContent = message;
      return row;
    }));
  }
}

function showError(error) {
  statusText.textContent = error.message || "The extension couldn’t read this tab.";
}

function saveDownload(name, blob) {
  const file = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = file;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(file), 1500);
}

async function command(type) {
  if (busy) return;
  busy = true;
  render(lastState);
  let error;
  try {
    const prefix = lastState?.platform || "skool";
    if (type === "export") {
      const entries = await request("export");
      if (!entries.length) return;
      if (prefix === "ezycourse") {
        saveDownload("ezycourse-video-urls.xlsx", videoWorkbook(entries));
      } else {
        const text = entries.map(({ url, title }) => `${url}\n${title}\n`).join("");
        saveDownload(`${prefix}-video-urls.txt`, new Blob([text], { type: "text/plain;charset=utf-8" }));
      }
    } else if (type === "exportNotes") {
      const notes = await request("exportNotes");
      if (!notes.length) return;
      const { name, blob } = markdownDownload(notes, prefix);
      saveDownload(name, blob);
    } else {
      lastState = await request(type);
    }
  } catch (caught) {
    error = caught;
  } finally {
    busy = false;
    render(lastState);
    if (error) showError(error);
  }
}

start.addEventListener("click", () => command("start"));
stop.addEventListener("click", () => command("stop"));
download.addEventListener("click", () => command("export"));
downloadNotes.addEventListener("click", () => command("exportNotes"));

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  render(await request("status"));
  setInterval(async () => {
    if (busy || lastState?.state !== "running") return;
    try {
      const state = await request("status");
      if (!busy) render(state);
    } catch (error) {
      showError(error);
    }
  }, 750);
})().catch(showError);
