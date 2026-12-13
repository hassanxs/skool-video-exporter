# Classroom URL Exporter

Classroom URL Exporter is a Chrome extension for saving video links and text-only lessons from Skool and EzyCourse courses you can open in Chrome.

| What’s in the lesson | What you can export |
| --- | --- |
| A Skool-hosted video | The signed `.m3u8` playback URL and lesson title in a text file |
| An embedded Loom video | The Loom link and lesson title in the same text file |
| An EzyCourse video hosted on Bunny Stream | A public 720p MP4 URL and the lesson title in an Excel workbook |
| Written lesson content | A Markdown file named after the lesson, with its title and formatted text. On Skool, this includes text on video lessons. |

## Install in Chrome

1. On GitHub, select **Code → Download ZIP** and extract the folder. You can also clone this repository.
2. In Chrome, enter `chrome://extensions` in the address bar and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Open the **Extensions** menu in Chrome and pin **Classroom URL Exporter** for quick access.

To update, replace the extension files in the same folder, click **Reload** on the extension’s card, and refresh the course tab.

## Scan and export

1. Sign in to your course in Chrome. On Skool, you can open a course or scan available courses from the community’s **Classroom** tab. On EzyCourse, open the course player on your school’s domain.
2. Click the extension icon and select **Start scan**. The extension uses the course curriculum to visit lessons in the current tab. Keep that tab open while it scans. You can reopen the popup anytime to check progress.
3. Select **Download .txt** on Skool or **Download Excel** on EzyCourse for video links. Use **Download Markdown** for written lesson content. **Stop scan** keeps the results already captured.

The extension starts playback briefly when Skool needs it to expose a URL. If Chrome blocks autoplay, click **Play** in the lesson or choose **Skip** in the on-page prompt.

## Export files

`skool-video-urls.txt` uses two lines per entry. The first is the URL and the second is the lesson title.

```text
https://stream.video.skool.com/example.m3u8?token=example
Introduction
https://www.loom.com/embed/0123456789abcdef0123456789abcdef
Workflow Walkthrough
```

`ezycourse-video-urls.xlsx` has one row per scanned video lesson in curriculum order, with columns **Sr#**, **Video title**, **Final URL**, and **Issue**. When an MP4 cannot be verified, the URL cell stays blank and the issue appears in the same row. The extension uses Bunny caption links from the lecture source to locate the 720p MP4 fallback. For videos without captions, it can use the Bunny player ID if another lesson established the CDN for the same video library. A header-only request checks that the CDN serves each MP4 without the browser session.

One lesson with written content downloads as an individual `.md` file. Multiple notes download in `skool-lesson-notes.zip` or `ezycourse-lesson-notes.zip` with a separate Markdown file inside for each lesson. The files preserve paragraphs, lists, and common text formatting. Skool video lessons can appear in both the video and Markdown exports.

## Troubleshooting

- **Start scan is disabled.** Open a Skool Classroom or EzyCourse course player in the active Chrome tab, then reopen the popup.
- **A lesson is missing.** Check the popup’s scan notes for lessons that the course locked or whose players did not expose supported links.
- **A video URL stopped working.** Signed playback and embed URLs can expire. Run a new scan to capture fresh URLs.
- **A Loom link opens in the player.** Use the link to watch the recording. Loom’s download option depends on your account and the owner’s permissions.

## Permissions and data

- `activeTab` and `scripting` let the extension read the current course tab when you invoke it.
- `storage` keeps results in Chrome’s session storage for that tab. Closing the tab, restarting Chrome, or starting a new scan clears those results.
- Downloads are generated locally. Keep exported files private because playback and embed URLs can contain signed tokens.

[Chrome’s guide to loading an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Skool’s supported video hosts](https://help.skool.com/article/58-video) · [Bunny Stream MP4 Fallback](https://bunny.net/docs/stream/mp4-downloads)
