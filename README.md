# Skool Video URL Exporter

Skool Video URL Exporter is a Chrome extension for saving video links and text-only lessons from a Skool Classroom you can open in Chrome.

| What’s in the lesson | What you can export |
| --- | --- |
| A Skool-hosted video | The signed `.m3u8` playback URL and lesson title in a text file |
| An embedded Loom video | The Loom link and lesson title in the same text file |
| A text-only lesson | A Markdown file named after the lesson, with its title and formatted text |

## Install in Chrome

1. On GitHub, select **Code → Download ZIP** and extract the folder. You can also clone this repository.
2. In Chrome, enter `chrome://extensions` in the address bar and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Open the **Extensions** menu in Chrome and pin **Skool Video URL Exporter** for quick access.

To update, replace the extension files in the same folder, click **Reload** on the extension’s card, and refresh the Skool tab.

## Scan and export

1. Sign in to Skool in Chrome. Open a course to scan its lessons, or open the community’s **Classroom** tab to scan available courses.
2. Click the extension icon and select **Start scan**. It opens collapsed modules and visits each lesson in the current tab. Keep that tab open while it scans. You can reopen the popup anytime to check progress.
3. Select **Download .txt** for video links or **Download Markdown** for text-only lessons. **Stop scan** keeps the results already captured.

The extension starts playback briefly when Skool needs it to expose a URL. If Chrome blocks autoplay, click **Play** in the lesson or choose **Skip** in the on-page prompt.

## Export files

`skool-video-urls.txt` uses two lines per entry. The first is the URL and the second is the lesson title.

```text
https://stream.video.skool.com/example.m3u8?token=example
Introduction
https://www.loom.com/embed/0123456789abcdef0123456789abcdef
Workflow Walkthrough
```

One text-only lesson downloads as an individual `.md` file. Multiple lessons download as `skool-lesson-notes.zip` with a separate Markdown file inside for each lesson. The files preserve paragraphs, lists, and common text formatting.

## Troubleshooting

- **Start scan is disabled.** Open a Skool Classroom or a lesson in the active Chrome tab, then reopen the popup.
- **A lesson is missing.** Check the popup’s scan notes. A lesson may use another video provider, such as YouTube or Vimeo.
- **A Skool URL stopped working.** Signed playback URLs can expire. Run a new scan to capture fresh URLs.
- **A Loom link opens in the player.** Use the link to watch the recording. Loom’s download option depends on your account and the owner’s permissions.

## Permissions and data

- `activeTab` and `scripting` let the extension read the current Skool tab when you invoke it.
- `storage` keeps results in Chrome’s session storage for that tab. Closing the tab, restarting Chrome, or starting a new scan clears those results.
- Downloads are generated locally. Keep exported files private because Skool playback URLs can contain signed tokens.

[Chrome’s guide to loading an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Skool’s supported video hosts](https://help.skool.com/article/58-video)
