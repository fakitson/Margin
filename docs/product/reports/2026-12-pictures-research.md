# Pictures: how the real sites take them (research, 2026-12-06)

Research only: no code was changed. Task T4 in [plans/agent-prompts](../plans/agent-prompts/README.md); feeds backlog B1 and B2.

## Summary

1. **claude.ai:** our upload matches what two maintained unofficial clients do: a multipart `file` field, a `file_uuid` back, and the message's `files` list. **Likely right.**
2. The newer client uses only the per-chat route (`…/conversations/{conv}/wiggle/upload-file`); the older one uses `/api/{org}/upload`. We try the old one first, so the first picture of a session may cost one or two failed requests. **Likely.**
3. **ChatGPT and Gemini:** a script-made `paste` event carrying a `File` is the one method seen working in a real extension (on Gemini). Our paste comes first, so it matches. **Likely.**
4. Which element ChatGPT's file input is, and whether its paste handler takes files from a script-made event, isn't documented anywhere found. **Guess.**
5. Nothing replaces a check on the real sites while logged in (B1, B2).

## claude.ai upload

| Point | What was found | How sure |
| --- | --- | --- |
| Route (newer) | `POST /api/organizations/{org}/conversations/{conv}/wiggle/upload-file`; the chat must exist first | Sure that this client uses it (cyber-wojtek/Claude-API, `client.py`) |
| Route (older) | `POST /api/{org}/upload` (no `organizations` segment) | Sure that this client uses it (st1vms/unofficial-claude-api, `client.py`); whether claude.ai still serves it: guess |
| Form fields | `file` (the picture, with file name and type). The older route also sends `orgUuid`; the newer sends nothing else | Sure (both clients) |
| Response | `file_uuid` (the newer client also accepts `id`), status 200 | Sure (both clients) |
| How the message points to it | The completion request's `files` list holds the ids: `"files": [file_uuid, …]`. `attachments` is only for text sent inline (`extracted_content`, `file_name`, `file_size`, `file_type`) | Sure (both clients agree) |
| Limits | Up to 5 files, 10 MB each | Likely (st1vms README; may be old) |

## ChatGPT

| Point | What was found | How sure |
| --- | --- | --- |
| Script-made paste with a `File` | No source for ChatGPT specifically. A script-made `paste` event doesn't change the page by itself (W3C), but the page's own paste handler does read its `clipboardData`, and ChatGPT's editor handles pasted files with its own handler | Likely |
| Hidden `<input type="file">` | ChatGPT has one for its "Add photos and files" button; its exact id or `accept` value wasn't found in any source | Guess |
| Pictures via a link (`?q=`) | Not possible: a link can only carry text. We already say so in the note when we fall back to a link | Sure (our code, `background.js`) |

## Gemini

| Point | What was found | How sure |
| --- | --- | --- |
| Script-made paste with a `File` | GemFlow (a Chrome extension) does exactly this: a `ClipboardEvent("paste")` with a `DataTransfer` holding the `File`, sent to `div[contenteditable="true"][role="textbox"]` after `focus()` | Sure that it does this; likely that it works |
| What can go wrong | GemFlow's notes: images don't paste unless the chat box is visible; "try clicking in the chat field first". Our helper tabs are in the background | Likely a risk for us |
| Fetching the picture inside Gemini | Gemini's page rules block fetching most images from other sites; GemFlow works around it. We send the picture's data from Margin, so this doesn't affect us | Sure (our code sends a data URL) |
| Fallback | GemFlow's last resort is the real clipboard (`navigator.clipboard.write` and `execCommand("paste")`), which needs the window in front | Sure that it does this |

## What our code does differently

- `src/claude-api.js`, `uploadFile`: tries `/api/{org}/upload`, then `/api/organizations/{org}/upload`, then the per-chat route, and remembers which one worked. It sends `orgUuid` on the first two only, takes `file_uuid` (or `uuid`, `file_id`, or the same inside `file`/`data`), and `send()` puts the ids in `files`. **This matches both clients.** The one difference: the newest client uses only the per-chat route, which we try last.
- `src/helper.js`, `attachPicture`: paste on the chat box (after `focus()`), then the page's file input (an `accept` that takes images first), then a drop on the box; it waits up to 3.5 s for a thumbnail to appear, then up to 25 s for the upload to finish. **Paste first matches GemFlow.** GemFlow waits a fixed 1 s and doesn't check that the picture was taken; we check, which is better.
- We paste in a background tab. GemFlow's note about the box needing to be visible is the biggest open risk; nothing found says whether a background tab counts as visible enough.

## Recommended changes

1. `src/claude-api.js`, `uploadFile`: when a chat id is known, try the per-chat route (`wiggle/upload-file`) **first**. It's what the most recent client uses, and it saves one or two failed requests on the first picture.
2. `src/helper.js`, `attachPicture`: if no thumbnail appears after the paste in a background tab, bring the tab to the front for a moment and paste once more, before the file input and drop. Margin can already show a helper tab (`gpt-show` in `src/background.js`, used when you ask to see it), but never does so by itself, so this would be new, and visible: only worth it if B2 shows the background paste fails.
3. B1 and B2 (real-site checks): on each site, watch the browser's Network panel while asking about a picture, and note which upload route answered and whether the thumbnail appeared from the paste, the file input or the drop. That settles every "guess" above.
4. No change to the `files` list or to the text `attachments`: both match.

## Sources

Dates: none of these pages showed a last-change date in the copy that was read; all were read on 2026-12-06.

- cyber-wojtek/Claude-API, `claude_webapi/client.py` (per-chat upload, `files`): https://github.com/cyber-wojtek/Claude-API
- st1vms/unofficial-claude-api, `claude_api/client.py` and README (`/api/{org}/upload`, `orgUuid`, `files`, limits): https://github.com/st1vms/unofficial-claude-api
- ruchdir/gemflow, `content.js` and README (paste into Gemini, visibility note): https://github.com/ruchdir/gemflow
- W3C Clipboard API (script-made clipboard events don't paste by themselves): https://www.w3.org/TR/2021/WD-clipboard-apis-20210806/
- web.dev, "How to paste files": https://web.dev/articles/clipboard/paste-files
