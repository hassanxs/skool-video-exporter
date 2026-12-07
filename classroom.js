(() => {
  if (globalThis.skoolClassroomLoaded) return;
  globalThis.skoolClassroomLoaded = true;

  const { route, matchesTask, playlist, loomVideo, line } = skoolExport;
  const sidebarSelector = 'aside, nav, [role="navigation"], [class*="CourseSidebar" i], [class*="ClassroomSidebar" i], [class*="CourseNavigation" i], [class*="ModuleList" i]';
  const playerSelector = "mux-player, mux-video, video";
  const headingSelector = 'h1, h2, h3, [role="heading"], [class*="PageTitle" i], [class*="LessonTitle" i]';
  const styledHeadingSelector = '[class*="__Title" i], [class*="TitleText" i]';
  const videoBoxSelector = '[class*="VideoPlayer" i], [class*="VideoEmbed" i], [class*="VideoThumbnail" i], [class*="VideoPlaceholder" i], [data-testid*="video" i]';
  const playSelector = 'media-play-button, [aria-label="Play" i], [aria-label^="Play " i], [title="Play" i], [title^="Play video" i], [data-testid="play-button"]';
  const sidebarRowSelector = 'a[href], summary, button, [role="button"], [tabindex], [aria-expanded], li, div, span';
  const excludedArea = 'header, footer, nav, aside, [role="dialog"], [role="navigation"]';
  const sortable = '[aria-roledescription="sortable"][aria-describedby^="DndDescribedBy-"]';
  let currentRun;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const titleOf = (element) => line(element?.innerText || element?.textContent);
  const labelOf = (element) => line(element?.getAttribute("aria-label") || titleOf(element));
  const visible = (element) => Boolean(element?.getClientRects().length) &&
    getComputedStyle(element).visibility !== "hidden";
  // Skool disables dragging for students but leaves the lessons and folders usable.
  const disabled = (element) => Boolean(element.closest(`[disabled], [data-locked="true"], [aria-disabled="true"]:not(${sortable})`));
  const clickable = (element) => element.matches('button, summary, [role="button"], [onclick], [tabindex="0"]') ||
    getComputedStyle(element).cursor === "pointer";

  function textLabels(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const labels = new Set();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      if (line(node.nodeValue) && element && !element.matches("style, script, title")) labels.add(element);
    }
    return [...labels];
  }

  async function waitFor(read, timeout, signal) {
    const deadline = performance.now() + timeout;
    while (!signal.aborted) {
      const value = read();
      if (value) return value;
      if (performance.now() >= deadline) return null;
      await sleep(150);
    }
    return null;
  }

  // Each lookup includes Mux's nested open shadow roots and slotted children.
  function deepElements(root, selector) {
    const matches = [];
    if (root instanceof Element && root.matches(selector)) matches.push(root);
    for (const element of root.querySelectorAll("*")) {
      if (element.matches(selector)) matches.push(element);
      if (element.shadowRoot) matches.push(...deepElements(element.shadowRoot, selector));
    }
    if (root.shadowRoot) matches.push(...deepElements(root.shadowRoot, selector));
    return matches;
  }

  function headingNear(element) {
    const media = element.getBoundingClientRect();
    let container = element.parentElement;
    for (; container && container !== document.body; container = container.parentElement) {
      const near = (candidate) => {
        if (!visible(candidate) || candidate.closest(excludedArea) || candidate.contains(element)) return false;
        const bounds = candidate.getBoundingClientRect();
        const distance = media.top - bounds.bottom;
        return distance >= -16 && distance <= 150 &&
          Math.abs(bounds.left - media.left) <= Math.max(48, media.width * 0.12) &&
          titleOf(candidate).length > 0 && titleOf(candidate).length <= 180;
      };
      const headings = [...container.querySelectorAll(`${headingSelector}, ${styledHeadingSelector}`)];
      const heading = headings.filter(near).at(-1) || textLabels(container).filter((candidate) => {
        if (!near(candidate)) return false;
        const style = getComputedStyle(candidate);
        return parseFloat(style.fontSize) >= 18 && Number(style.fontWeight) >= 500;
      }).at(-1);
      if (heading) return heading;
    }
    return null;
  }

  function lessonHeading() {
    const firstVideo = [...document.querySelectorAll(playerSelector)].find(visible) || videoPosters()[0];
    const nearVideo = firstVideo && headingNear(firstVideo);
    if (nearVideo) return nearVideo;
    const headings = [...document.querySelectorAll(`${headingSelector}, ${styledHeadingSelector}`)]
      .filter((element) => visible(element) && !element.closest(excludedArea) && titleOf(element) &&
        (element.matches(headingSelector) || parseFloat(getComputedStyle(element).fontSize) >= 19));
    return headings.find((element) => {
      const box = element.getBoundingClientRect();
      return box.left >= innerWidth * 0.32 && box.top + scrollY >= 115;
    }) || headings[0];
  }

  function linkRows(root, predicate) {
    return [...root.querySelectorAll("a[href]")].flatMap((element) => {
      const target = route(element.href);
      if (!target || !visible(element) || disabled(element) || !predicate(target)) return [];
      return [{ element, target, title: labelOf(element) }];
    });
  }

  async function planCourses(task, signal) {
    const classroom = route(task.url).classroom;
    const courseLinks = () => linkRows(document, (target) => target.classroom === classroom && target.course && !target.lesson);
    await waitFor(() => courseLinks().length || courseCards().length, 3500, signal);
    const links = courseLinks();
    const tasks = new Map(links.map(({ target, title }) => [target.course, { kind: "course", url: target.url, title }]));
    for (const card of courseCards()) {
      const target = route(card.querySelector("a[href]")?.href);
      if (target?.course && tasks.has(target.course)) continue;
      const title = cardTitle(card);
      if (title && ![...tasks.values()].some((entry) => entry.title === title)) {
        tasks.set(title, { kind: "course", url: classroom, title, card: true });
      }
    }
    return tasks.size ? { tasks: [...tasks.values()] } :
      { issues: ["No openable courses were found. Open a course from Classroom and start the scan there."] };
  }

  function cardTitle(card) {
    return titleOf(card.querySelector('h2, h3, h4, [class*="Title" i]')) ||
      line(card.innerText?.split("\n").find((part) => line(part)));
  }

  function courseCards() {
    const selector = '[class*="CourseCard" i], [class*="CourseItem" i], [data-testid*="course-card" i]';
    const cards = [...document.querySelectorAll(selector)].filter((card) =>
      visible(card) && !disabled(card) && card.querySelector("img, picture") && cardTitle(card) &&
      !/^(?:unlock at|join to unlock|locked$)/im.test(card.innerText || ""));
    return cards.filter((card) => !cards.some((other) => other !== card && card.contains(other)));
  }

  function findSidebar(course, heading) {
    const rows = linkRows(document, (target) =>
      target.classroom === course.classroom && target.course === course.course && target.lesson);
    const semantic = [...document.querySelectorAll(sidebarSelector)].filter((element) =>
      visible(element) && !element.contains(heading) &&
      (rows.some((row) => element.contains(row.element)) ||
       /CourseSidebar|ClassroomSidebar|ModuleList|CourseNavigation/i.test(element.className) ||
       element.matches("aside") && element.querySelector("summary, [aria-expanded]")));

    const reference = heading || nativePlayers()[0] || videoPosters()[0];
    if (reference) {
      const bounds = reference.getBoundingClientRect();
      const atLeft = (element) => {
        const box = element.getBoundingClientRect();
        return box.width >= 125 && box.right <= bounds.left - 8 && box.right >= bounds.left - 250 &&
          box.left >= bounds.left - 620 && box.top <= bounds.top + 330;
      };
      // Skool can render its navigation as plain divs. Find the column from its
      // clickable labels when neither links nor a named sidebar are present.
      const seeds = rows.length ? rows.map((row) => row.element) :
        textLabels(document.body).filter((element) => !element.closest(excludedArea) && titleOf(element).length <= 180);
      const columns = new Set();
      for (const seed of seeds) {
        const box = seed.getBoundingClientRect();
        if (!visible(seed) || box.left < bounds.left - 620 || box.right >= bounds.left - 8 ||
            (!rows.length && !clickable(seed) && !clickable(seed.parentElement) &&
              !seed.closest("button, [role=button], [tabindex]"))) continue;
        let column;
        for (let element = seed; element && element !== document.body; element = element.parentElement) {
          if (atLeft(element) && element.getBoundingClientRect().height >= 95) column = element;
        }
        if (column) columns.add(column);
      }
      const ranked = [...columns].map((element) => ({
        element,
        count: lessonControls(element).length + rows.filter((row) => element.contains(row.element)).length
      })).filter(({ count }) => count).sort((a, b) => b.count - a.count);
      if (ranked.length) return ranked[0].element;
    }
    return semantic.sort((a, b) => b.querySelectorAll("a").length - a.querySelectorAll("a").length)[0] || null;
  }

  function folderControl(element) {
    if (element.matches('summary, [aria-expanded], [data-state="open"], [data-state="closed"]')) return true;
    if (/folder|expand|accordion/i.test(element.className)) return true;
    return [...element.querySelectorAll("svg")].some((icon) => {
      const description = [icon.getAttribute("class"), icon.getAttribute("data-icon"), icon.getAttribute("aria-label")].join(" ");
      if (/chevron|caret|expand/i.test(description)) return true;
      const path = icon.querySelector("path");
      const points = icon.querySelector("polyline")?.getAttribute("points") || "";
      return /^(?:6 9|6 15|5 9|5 15|8 10|8 14)[ ,]+12[ ,]+(?:15|9|16|8|14|10)[ ,]+(?:18|19|16)[ ,]+(?:9|15|10|14)$/.test(points.trim()) ||
        /^(?:m6\s*9l6\s*6\s*6\s*-6|m6\s*15l6\s*-6\s*6\s*6|m19\s*9l-7\s*7-7\s*-7)z?$/i.test(path?.getAttribute("d")?.trim() || "") ||
        singleChevron(path, icon, element);
    });
  }

  function sortableFolder(element) {
    return element.nextElementSibling && (element.querySelector("[title]") || element.querySelector("svg")) &&
      !element.querySelector("a[href]");
  }

  function singleChevron(path, icon, row) {
    if (!path || icon.querySelectorAll("path, circle, rect, line, polygon").length !== 1) return false;
    const bounds = icon.getBoundingClientRect();
    const parent = row.getBoundingClientRect();
    if (bounds.width > 30 || bounds.left < parent.left + parent.width * 0.65 || /z/i.test(path.getAttribute("d") || "")) return false;
    const length = path.getTotalLength();
    if (!length) return false;
    const left = path.getPointAtLength(0);
    const middle = path.getPointAtLength(length / 2);
    const right = path.getPointAtLength(length);
    const width = Math.abs(right.x - left.x);
    return width > 0 && Math.abs(left.y - right.y) <= width * 0.15 &&
      Math.abs(middle.x - (left.x + right.x) / 2) <= width * 0.15 &&
      Math.abs(middle.y - left.y) >= width * 0.2;
  }

  function lessonControls(sidebar) {
    if (!sidebar) return [];
    const filtered = [...sidebar.querySelectorAll(sidebarRowSelector)].filter((element) => {
      if (element.closest(sortable) || element.querySelector(sortable)) return false;
      const link = element.closest("a[href]");
      if ((link && !link.getAttribute("href").startsWith("#")) ||
          element.querySelector("a[href]") || disabled(element) || !visible(element)) return false;
      const label = titleOf(element);
      if (!label || label.length > 180 || /^(?:\d+%|more|complete|mark as complete|edit|add (?:page|lesson)|course settings)$/i.test(label)) return false;
      return element.matches('summary, button, [role="button"], [aria-expanded]') ||
        (clickable(element) && element.getBoundingClientRect().height <= 84 && element.innerText?.trim().split("\n").filter(Boolean).length <= 2);
    });
    const filteredSet = new Set(filtered);
    return filtered.filter((element) => {
      // Keep the outermost clickable element for this row, including its chevron.
      for (let parent = element.parentElement; parent && parent !== sidebar; parent = parent.parentElement) {
        if (filteredSet.has(parent) && titleOf(parent) === titleOf(element)) return false;
      }
      return true;
    });
  }

  async function expandFolders(sidebar, signal, onExpand = () => {}) {
    if (!sidebar) return;
    const visited = new WeakSet();
    // The sortable header can be nested inside another element with the same
    // label. Find it directly and activate the chevron, as a student would.
    for (let depth = 0; depth < 20 && !signal.aborted; depth++) {
      const headers = [...sidebar.querySelectorAll(sortable)]
        .filter((header) => !visited.has(header) && visible(header) && !disabled(header) && sortableFolder(header));
      if (!headers.length) break;
      for (const header of headers) {
        if (signal.aborted || !header.isConnected) continue;
        visited.add(header);
        const opened = () => header.nextElementSibling?.childElementCount;
        if (opened()) continue;
        const arrow = header.querySelector("svg") || header.lastElementChild;
        arrow?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        if (!await waitFor(opened, 350, signal) && !signal.aborted) {
          header.click();
          await waitFor(opened, 500, signal);
        }
        if (onExpand()) return;
      }
    }

    const attempted = new Set();
    const visibleRows = () => new Set([
      ...[...sidebar.querySelectorAll("a[href]")].filter(visible).map((row) => row.href),
      ...lessonControls(sidebar).filter((row) => !folderControl(row)).map(titleOf)
    ]);
    for (let pass = 0; pass < 20 && !signal.aborted; pass++) {
      const folders = lessonControls(sidebar).filter((element) => folderControl(element) &&
        !element.matches('[aria-expanded="true"], [data-state="open"], details[open] > summary'));
      const pending = folders.filter((element) => !attempted.has(labelOf(element)));
      if (!pending.length) break;
      for (const folder of pending) {
        if (!folder.isConnected || signal.aborted) continue;
        attempted.add(labelOf(folder));
        const stateKnown = folder.matches("summary, [aria-expanded], [data-state]");
        const before = stateKnown ? null : visibleRows();
        folder.click();
        await sleep(120);
        if (before?.size && folder.isConnected && !signal.aborted) {
          const after = visibleRows();
          if (after.size < before.size && [...after].every((href) => before.has(href))) {
            // Some chevron rows lack aria-expanded. Restore a folder if the click closed it.
            folder.click();
            await sleep(120);
          }
        }
        if (onExpand()) return;
      }
    }
  }

  async function planLessons(task, signal) {
    let course = route(location.href);
    if (task.card && !course.course) {
      const card = courseCards().find((element) => cardTitle(element) === task.title);
      if (!card) return { issues: [`${task.title} — course card unavailable`] };
      (card.querySelector("a[href]") || card).click();
      course = await waitFor(() => {
        const locationRoute = route(location.href);
        return locationRoute?.course && locationRoute;
      }, 8000, signal);
      if (!course) return { issues: [`${task.title} — course did not open`] };
    }
    const sameCourse = (target) => target.classroom === course.classroom && target.course === course.course;
    const heading = await waitFor(lessonHeading, 3400, signal);
    const sidebar = findSidebar(course, heading);
    const tasks = new Map();
    let visibleOrder = [];
    function discover() {
      const rows = linkRows(sidebar || document, (target) => sameCourse(target) && target.lesson).map(
        ({ element, target, title }) => ({ element, kind: "lesson", url: target.url, title })
      );
      for (const element of lessonControls(sidebar)) {
        if (folderControl(element)) continue;
        const title = titleOf(element);
        if (!rows.some((row) => row.title === title)) rows.push({ element, kind: "lesson", url: course.url, title, click: true });
      }
      rows.sort((a, b) => a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      visibleOrder = [];
      for (const { element, ...row } of rows) {
        const key = row.click ? `click:${row.title}` : row.url;
        visibleOrder.push(key);
        tasks.set(key, row);
      }
    }
    discover();
    await expandFolders(sidebar, signal, discover);
    const title = titleOf(heading) || tasks.get(course.url)?.title;
    const discovered = tasks.size;
    for (const [key, row] of tasks) {
      const exactRoute = !row.click && row.url === course.url;
      const sameTitle = (row.click || !course.lesson) && title && row.title === title;
      if (exactRoute || sameTitle) tasks.delete(key);
    }
    return {
      tasks: [
        { kind: "lesson", url: course.url, title },
        ...[...new Set([...visibleOrder, ...tasks.keys()])].map((key) => tasks.get(key)).filter(Boolean)
      ],
      issues: discovered ? [] : ["The sidebar couldn’t be read. The scan will still try the open lesson."]
    };
  }

  function nativePlayers() {
    return [...document.querySelectorAll(playerSelector)].filter((element) =>
      visible(element) && !element.parentElement?.closest(playerSelector) &&
      (element.matches("mux-player, mux-video") || sourcesIn(element).size));
  }

  function embeddedVideoUrls() {
    const urls = new Set();
    for (const frame of document.querySelectorAll("iframe[src], iframe[data-src]")) {
      if (!visible(frame) || frame.closest(excludedArea)) continue;
      for (const source of [frame.getAttribute("src"), frame.getAttribute("data-src")]) {
        if (!source) continue;
        try {
          const url = new URL(source, location.href);
          if (loomVideo(url.href) || /(^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|wistia\.com|wistia\.net)$/i.test(url.hostname)) {
            urls.add(url.href);
            break;
          }
        } catch {
          // A placeholder frame can exist until the embed is ready.
        }
      }
    }
    return [...urls];
  }

  function sourcesIn(player) {
    const sources = new Map();
    for (const element of deepElements(player, "mux-player, mux-video, video, source")) {
      for (const value of [element.getAttribute("src"), element.getAttribute("cast-src"), element.currentSrc]) {
        const stream = playlist(value);
        if (stream && !sources.has(stream.key)) sources.set(stream.key, stream);
      }
    }
    return sources;
  }

  function pausePlayer(player) {
    for (const video of deepElements(player, "video")) video.pause();
  }

  function tryPlaying(player) {
    const play = deepElements(player, playSelector).find(visible);
    const videos = deepElements(player, "video");
    const restore = videos.map((video) => ({ video, wasMuted: video.muted, wasPaused: video.paused }));
    for (const video of videos) video.muted = true;
    if (play) play.click();
    for (const video of videos) video.play().catch(() => {});
    return () => {
      for (const { video, wasMuted, wasPaused } of restore) {
        if (wasPaused) video.pause();
        video.muted = wasMuted;
      }
      if (!restore.length) pausePlayer(player);
    };
  }

  function videoPosters() {
    const roots = new Set();
    const seeds = document.querySelectorAll(`${videoBoxSelector}, img, picture, svg, [role="img"], [style*="background"]`);
    for (const seed of seeds) {
      if (!visible(seed) || seed.closest(`${excludedArea}, ${playerSelector}`)) continue;
      const icon = seed.getBoundingClientRect();
      for (let box = seed; box && box !== document.body; box = box.parentElement) {
        const bounds = box.getBoundingClientRect();
        if (bounds.width < 225 || bounds.height < 120) continue;
        const ratio = bounds.width / bounds.height;
        if (ratio < 1.35 || ratio > 2.15 || !box.matches("div, img, picture, button, [role=img], [role=button]")) break;
        const wideImage = seed.matches("img, picture, [role=img]") && icon.width >= bounds.width * 0.85;
        const centerIcon = icon.width <= 80 && icon.height <= 80 &&
          Math.abs(icon.x + icon.width / 2 - bounds.x - bounds.width / 2) <= bounds.width * 0.13 &&
          Math.abs(icon.y + icon.height / 2 - bounds.y - bounds.height / 2) <= bounds.height * 0.16;
        if ((wideImage || centerIcon || box.matches(videoBoxSelector)) &&
            (clickable(box) || clickable(seed) || box.querySelector(playSelector)) &&
            !box.closest("a[href]") && !box.querySelector(`${playerSelector}, iframe`)) {
          roots.add(box);
          break;
        }
      }
    }
    return [...roots].filter((box) => ![...roots].some((parent) => box !== parent && parent.contains(box)));
  }

  function playPlaceholders() {
    const posters = videoPosters();
    const buttons = [...document.querySelectorAll(playSelector)].filter((element) =>
      visible(element) && !disabled(element) && !element.closest(playerSelector) &&
      !element.closest(excludedArea) && (element.closest(videoBoxSelector) ||
        element.closest("main, article") || posters.some((box) => box.contains(element))));
    for (const box of posters) {
      if (!visible(box) || disabled(box) || box.querySelector(playerSelector) ||
          buttons.some((button) => box.contains(button)) || !headingNear(box)) continue;
      buttons.push(box);
    }
    return buttons;
  }

  function activatePoster(poster) {
    poster.scrollIntoView({ block: "center" });
    if (poster.matches(playSelector)) {
      poster.click();
      return;
    }
    // The clickable overlay can be a sibling of the poster image.
    const bounds = poster.getBoundingClientRect();
    const clientX = bounds.left + bounds.width / 2;
    const clientY = bounds.top + bounds.height / 2;
    const hit = document.elementFromPoint(clientX, clientY);
    if (hit && !hit.closest("a[href]") && poster.parentElement?.contains(hit)) {
      hit.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, clientX, clientY }));
    } else {
      poster.click();
    }
  }

  function requestPlay(title, send) {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
    const shadow = host.attachShadow({ mode: "closed" });
    const box = document.createElement("div");
    box.style.cssText = "display:flex;gap:14px;align-items:center;max-width:360px;padding:12px 16px;background:#14231e;color:#fff;border-radius:8px;font:14px system-ui;box-shadow:0 4px 20px #0004";
    const text = document.createElement("span");
    text.textContent = "Click Play on the lesson video to capture its URL.";
    const skip = document.createElement("button");
    skip.type = "button";
    skip.textContent = "Skip";
    skip.style.cssText = "cursor:pointer;padding:5px 9px;border-radius:4px;border:0";
    let skipped = false;
    skip.addEventListener("click", () => { skipped = true; });
    box.append(text, skip);
    shadow.append(box);
    document.body.append(host);
    send("progress", { message: `Click Play in the classroom for ${title}, or skip this video.` }).catch(() => {});
    return { skipped: () => skipped, close: () => host.remove() };
  }

  async function captureLesson(task, signal, send) {
    const heading = await waitFor(lessonHeading, 3000, signal);
    if (task.click && titleOf(heading) !== task.title) {
      const before = route(location.href);
      const previousVideo = nativePlayers()[0] || videoPosters()[0];
      const sidebar = findSidebar(before, heading);
      const locate = () => lessonControls(sidebar).find((row) => !folderControl(row) && titleOf(row) === task.title);
      if (!locate()) await expandFolders(sidebar, signal, locate);
      const element = locate();
      element?.click();
      const opened = element && await waitFor(() => {
        const currentHeading = lessonHeading();
        return titleOf(currentHeading) === task.title ||
          (route(location.href)?.lesson !== before.lesson &&
            (currentHeading && currentHeading !== heading || previousVideo && !previousVideo.isConnected));
      }, 7000, signal);
      if (!opened) return { issues: [`${task.title} — lesson did not open`] };
    }
    const lessonUrl = route(location.href)?.url;
    const title = task.click && task.title || titleOf(lessonHeading()) || task.title || "Untitled lesson";
    const found = new Map();
    const handled = new Set();
    const issues = [];
    let placeholders = playPlaceholders();
    if (!nativePlayers().length && !placeholders.length && !embeddedVideoUrls().length) {
      await waitFor(() => nativePlayers().length || playPlaceholders().length || embeddedVideoUrls().length, 2200, signal);
      placeholders = playPlaceholders();
    }

    async function capturePlayer(player) {
      handled.add(player);
      let sources = sourcesIn(player);
      if (!sources.size && !signal.aborted) {
        player.scrollIntoView({ block: "nearest" });
        const restore = tryPlaying(player);
        try {
          const read = () => {
            const current = sourcesIn(player);
            return current.size ? current : null;
          };
          sources = await waitFor(read, 2400, signal);
          if (!sources && !signal.aborted) {
            const prompt = requestPlay(title, send);
            try {
              sources = await waitFor(() => prompt.skipped() ? new Map() : read(), 18000, signal);
            } finally {
              prompt.close();
            }
          }
        } finally {
          restore();
        }
      }
      if (!sources?.size) {
        issues.push(`${title} — player did not expose a Skool playlist`);
        return;
      }
      const videoTitle = found.size ? line(player.getAttribute("metadata-video-title")) || titleOf(headingNear(player)) : title;
      for (const stream of sources.values()) {
        found.set(stream.key, { url: stream.url, title: videoTitle || title });
      }
    }

    for (const player of nativePlayers()) {
      if (signal.aborted) break;
      await capturePlayer(player);
    }
    for (const placeholder of placeholders) {
      if (signal.aborted || !placeholder.isConnected) continue;
      activatePoster(placeholder);
      const read = () => nativePlayers().find((element) => !handled.has(element));
      let player = await waitFor(read, 3200, signal);
      if (!player && !signal.aborted) {
        const prompt = requestPlay(title, send);
        try {
          const selected = await waitFor(() => prompt.skipped() ? { skip: true } : read(), 18000, signal);
          if (selected && !selected.skip) player = selected;
        } finally {
          prompt.close();
        }
      }
      if (player) {
        try { await capturePlayer(player); } finally { pausePlayer(player); }
      } else {
        issues.push(`${title} — play control did not open a Skool player`);
      }
    }
    if (route(location.href)?.url !== lessonUrl) return { issues: [`${title} — the lesson changed during capture`] };
    const embedded = embeddedVideoUrls();
    for (const url of embedded) {
      const video = loomVideo(url);
      if (video) found.set(video.key, { url: video.url, title: task.title || title });
    }
    const empty = !found.size && !issues.length;
    const mediaInBody = [...document.querySelectorAll(".skool-editor2 :is(video, iframe)")].some(visible);
    const note = empty && !embedded.length && !mediaInBody ? collectLessonNote(task.title || title) : null;
    return { entries: [...found.values()], issues, note, withoutVideo: empty && !note };
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.type === "cancel" && currentRun?.id === message.id) currentRun.controller.abort();
    if (message.type !== "scan") return;
    if (!matchesTask(location.href, message.task)) return;
    respond({ accepted: true });
    if (currentRun?.id === message.id && currentRun.step === message.step) return;
    currentRun?.controller.abort();
    const controller = new AbortController();
    const { signal } = controller;
    const { id, step, task } = message;
    currentRun = { id, step, controller };
    const send = (type, data) => chrome.runtime.sendMessage({ type, id, step, ...data });
    (async () => {
      let result;
      try {
        if (task.kind === "index") result = await planCourses(task, signal);
        if (task.kind === "course") result = await planLessons(task, signal);
        if (task.kind === "lesson") result = await captureLesson(task, signal, send);
      } catch {
        result = { issues: [`${task.title || "Classroom"} — page could not be read`] };
      }
      if (!signal.aborted) await send("result", result);
    })().catch(() => {});
  });
})();
