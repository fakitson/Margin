// Share findings (IDEAS step 11): a chat's notes, or a study session's, as a short summary for
// people who weren't there (src/findings.js): for each, the line, the question and the key part
// of the answer. Untick what you'd rather keep to yourself, give it a title, then Copy (rich text
// for a document, plain text for a group chat), Copy link (share-link.js), Save .md or Print.
// Opened from a chat's notes list (Share), or a session or a folder on your notes page (Share
// findings); the address names what's shared: #<the chat's storage key>, #session=<id> or #folder=<name>.
const FI = globalThis.MarginFindings;
const LINK = globalThis.MarginShareLink;
const { esc, line, md, dir, composing, dress } = globalThis.MarginMd;
dress(document);
const $ = (id) => document.getElementById(id);
const CHECK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.6 6.3 2.3 2.3 4.6-4.9"/></svg>';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
let doc = { title: "", from: "", day: "", notes: [] };
const off = new Set(); // findings you left out, by ref
const whole = new Set(); // findings shown with their whole answer, by ref

// What's shared, with your choices: the findings you left in (whole answers where you asked)
const picked = () => doc.notes.filter((f) => !off.has(f.ref)).map((f) => (whole.has(f.ref) ? { ...f, a: f.full, cut: false } : f));
const current = () => ({ ...doc, title: $("title").value.replace(/\s+/g, " ").trim() || doc.title });
let saidTimer = 0;
function say(text) {
  $("said").textContent = text;
  clearTimeout(saidTimer);
  saidTimer = setTimeout(() => ($("said").textContent = ""), 6000);
}

function render() {
  document.title = `Share · ${doc.title} · Margin`;
  $("title").value = doc.title;
  $("sub").textContent = [doc.from, doc.day].filter(Boolean).join(" · ");
  if (!doc.notes.length) {
    $("list").innerHTML = '<div class="empty">No notes with an answer here yet.</div>';
    for (const id of ["copy", "link", "save", "print"]) $(id).disabled = true;
    $("tip").hidden = true;
    return;
  }
  $("list").innerHTML = doc.notes
    .map((f) => {
      const quote = f.quote ? `<div class="q"${dir(f.quote)}>${line(f.quote, { max: 400 })}</div>` : "";
      const more = f.cut ? '<button class="whole" type="button">Whole answer</button>' : "";
      return `<section class="f" data-ref="${esc(f.ref)}"><button class="tick" type="button" role="checkbox" aria-checked="true" aria-label="Share “${esc(f.title)}”">${CHECK}</button><div class="body"><div class="ft"${dir(f.title)}><span class="n"></span> ${esc(f.title)}${f.key ? ' <span class="star" title="Key idea">★</span>' : ""}</div>${quote}<div class="ask"${dir(f.q)}>${esc(f.q)}</div><div class="a">${md(f.a)}</div>${more}</div></section>`;
    })
    .join("");
  number();
}
// The findings you left in, numbered 1, 2, 3 …
function number() {
  let n = 0;
  for (const sec of $("list").querySelectorAll(".f")) sec.querySelector(".n").textContent = off.has(sec.dataset.ref) ? "" : `${++n}.`;
  const all = doc.notes.length;
  $("tip").textContent = n === all ? "Untick anything you'd rather keep to yourself." : `${n} of ${plural(all, "note")} will be shared.`;
  for (const id of ["copy", "link", "save", "print"]) $(id).disabled = !n;
}

$("list").addEventListener("click", (e) => {
  const sec = e.target.closest(".f");
  if (!sec) return;
  const ref = sec.dataset.ref;
  const f = doc.notes.find((x) => x.ref === ref);
  if (e.target.closest(".tick")) {
    if (off.has(ref)) off.delete(ref);
    else off.add(ref);
    sec.classList.toggle("off", off.has(ref));
    e.target.closest(".tick").setAttribute("aria-checked", String(!off.has(ref)));
    number();
  } else if (e.target.closest(".whole") && f) {
    if (whole.has(ref)) whole.delete(ref);
    else whole.add(ref);
    sec.querySelector(".a").innerHTML = md(whole.has(ref) ? f.full : f.a);
    e.target.closest(".whole").textContent = whole.has(ref) ? "Just the key part" : "Whole answer";
  }
});
$("title").addEventListener("input", () => (document.title = `Share · ${current().title} · Margin`));
$("title").addEventListener("keydown", (e) => e.key === "Enter" && !composing(e) && $("title").blur());

// To the clipboard, as rich text and as plain text (where you paste picks the one it takes)
async function toClipboard(text, html) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
  } catch {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      say("Couldn't copy. Save .md instead?");
      return false;
    }
  }
  return true;
}
// Copy: rich text for a document, plain text for a group chat
$("copy").addEventListener("click", async () => {
  const d = current();
  const list = picked();
  if (await toClipboard(FI.text(d, list), FI.html(d, list))) say(`Copied ${plural(list.length, "finding")}. Paste it in your group chat or a document.`);
});
// Copy link: the notes inside a link anyone can open (in a document it's the title, as a link)
$("link").addEventListener("click", async () => {
  const d = current();
  const list = picked();
  const url = await LINK.pack(d, list);
  if (!(await toClipboard(url, `<a href="${esc(url)}">${esc(d.title)}</a>`))) return;
  say(url.length > LINK.LONG ? "Link copied. It's long, some apps cut it. Fewer notes make it shorter." : `Link copied. Whoever has it can read ${list.length === 1 ? "this note" : `these ${list.length} notes`}.`);
});
// Save .md: a Markdown file in your Downloads
const fileName = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Findings";
$("save").addEventListener("click", () => {
  const d = current();
  const url = URL.createObjectURL(new Blob([FI.markdown(d, picked())], { type: "text/markdown" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${fileName(d.title)} (findings).md` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say("Saved to your Downloads.");
});
$("print").addEventListener("click", () => print());

(async () => {
  const F = globalThis.MarginFolders;
  let h = "";
  try {
    h = decodeURIComponent(location.hash.slice(1));
  } catch {}
  const [, what, name] = h.match(/^(session|folder)=(.+)$/) || [];
  doc = { title: "Nothing to share here", from: "", day: "", notes: [] };
  if (what === "session") {
    const all = await chrome.storage.local.get(null);
    const s = globalThis.MarginSessions.clean(all.sessions).list.find((x) => x.id === name);
    if (s) doc = FI.fromSession(s, globalThis.MarginSessionNotes.notesOf(s, F.gather(all, all.folders)));
    else doc.title = "This session isn't here any more";
  } else if (what === "folder") {
    const all = await chrome.storage.local.get(null);
    doc = FI.fromFolder(name, F.gather(all, all.folders).filter((it) => it.folder === name));
  } else if (F.NOTE_KEY.test(h)) {
    const got = await chrome.storage.local.get(h);
    doc = FI.fromChat(got[h], h);
  }
  render();
})();
