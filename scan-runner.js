(() => {
  globalThis.registerClassroomScanner = (handlers) => {
    let currentRun;

    chrome.runtime.onMessage.addListener((message, sender, respond) => {
      if (sender.id !== chrome.runtime.id) return;
      if (message.type === "cancel" && currentRun?.id === message.id) currentRun.controller.abort();
      if (message.type !== "scan") return;
      if (!skoolExport.matchesScanTask(location.href, message.task)) return;
      const { id, step, task } = message;
      const scan = handlers[task.kind];
      if (!scan) return;
      respond({ accepted: true });
      if (currentRun?.id === id && currentRun.step === step) return;
      currentRun?.controller.abort();
      const controller = new AbortController();
      const { signal } = controller;
      currentRun = { id, step, controller };
      const send = (type, data) => chrome.runtime.sendMessage({ type, id, step, ...data });

      (async () => {
        let result;
        try {
          result = await scan(task, signal, send);
        } catch {
          result = { issues: [`${task.title || "Classroom"} — page could not be read`] };
        }
        if (!signal.aborted) await send("result", result);
      })().catch(() => {});
    });
  };
})();
