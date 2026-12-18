# Universal Video Controls

Keyboard shortcuts for HTML5 video, live playback and bookmarks. [Chrome Web Store](https://chromewebstore.google.com/detail/universal-video-controls/ejjlofmioefodnodednjdjebfihimfch) · [Privacy policy](https://saikirannim.github.io/universal-video-controls/privacy.html)

In Chrome, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the `universal-video-controller` folder. After updates, reload the extension and refresh existing video tabs.

The extension only shows feedback after a shortcut. Opening a video or changing episodes is silent. If you see a startup banner, check for an older copy in `chrome://extensions`, then refresh the video tab. The popup footer shows the installed version.

## Version 19.0

This release combines the 17.0 settings dashboard, the planned 18.0 playback tools and 19.0 streaming and study tools in a single update. Use the popup's Playback, Tools and Bookmarks tabs to review the active shortcuts and manage notes for the main frame.

| Default | Action |
| --- | --- |
| P | Toggle Picture in Picture where allowed |
| Space | Tap to toggle play or hold for 300 ms to temporarily switch to 2× |
| B | Set the start, set an end at least 0.25 seconds later, then clear the loop |
| Comma / period | Pause and step one configured frame interval backward or forward |
| Y | Start or cancel the timer for this video (30 minutes by default) |
| C | Toggle 1.25× catch-up until within two seconds of the seekable live edge |
| V / N | Save or cycle through bookmarks for a recorded video |
| T | Dim the area around the video |
| = / - / R | Zoom in, zoom out, reset to original size |
| Escape | Reset zoom and cinema mode |

Smart rewind and resume are off by default. Smart rewind replays five seconds after a 30-second pause if you haven't moved the playhead. Resume applies to recordings at least 30 seconds long when started near the beginning. Saved positions and bookmarks require secure pages and stable video identifiers. Changing a media URL or duration can prevent matching. The popup manages bookmarks in the top frame. Frame stepping is approximate, particularly for variable frame rates. Timers apply to the current video and are cancelled when the source or controls change.

## Settings

Open **Settings** in the popup to change global defaults. Use the checkbox beside the hostname to pause shortcuts for that site, or **Customize site** to edit a profile. The global switch takes precedence. Embedded players use the top-level hostname. Subdomains have separate profiles.

- Select a shortcut and press a single key. Backspace clears it and Escape cancels. Resolve highlighted duplicates before saving.
- Set each seek pair to 1–600 seconds. Netflix keeps its native 10-second jumps.
- Preview detailed, minimal or hidden feedback. Adjust position, size, opacity, theme, accent and duration.
- Choose **Save changes** to apply settings to open tabs. **Use global settings** clears a profile after saving. Changing any site binding saves that site's entire key layout. Other preferences inherit global values unless changed.

The storage permission saves preferences and the hostnames you customize in local browser storage. Settings do not sync between devices.

## Default shortcuts

Shortcuts target the video with the largest visible area in the focused frame. For embedded players, click inside the player first. Typing in text fields and using modifier keys leaves the shortcuts inactive.

| Key | Action |
| --- | --- |
| S or K | Play or pause |
| A / D | Back / forward 5 seconds |
| J / L | Back / forward 10 seconds |
| 0–9 | Jump to 0–90% in 10% steps |
| End | Jump to the end or live edge |
| [ / ] | Decrease / increase speed by 0.25× (0.25× to 4×) |
| Backslash | Reset to 1× |
| ↑ / ↓ | Raise / lower volume by 5 percentage points |
| M | Toggle mute |
| F | Toggle fullscreen |

Live rewind depends on the player providing a seekable window. On Twitch and detected YouTube live players, jumps stay within the current continuous buffer. YouTube's own live button handles End when available. Other live players use the most recent seekable range. The extension does not record streams or add a buffer. Player focus outlines are suppressed during shortcut use and restored on Tab or blur.

## Netflix

On Netflix watch pages, S and K toggle playback. S replaces Skip Intro. A/D and J/L both use Netflix's 10-second controls. With buttons hidden the extension sends Space or the arrow keys to the player. If Netflix ignores these, reveal the controls or use the physical arrow keys. The extension leaves digits, End and speed keys alone. Feedback reflects observed changes. Netflix can also display its own indicators.

## Testing

Run these checks from the `universal-video-controller` directory.

Run `node netflix.test.cjs`, `node twitch.test.cjs` and `node playback.test.cjs` for simulated player checks.

Open tests.html in Chrome without the extension injected on file URLs. The page loads the content scripts directly and reports the test results.

Run `node browser.test.cjs` with Playwright and its full Chromium browser installed. The test uses a temporary browser profile and local fixtures. Set PLAYWRIGHT_PACKAGE to the package path if installed outside the project.
