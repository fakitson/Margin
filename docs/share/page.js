// Opens a shared link (../share.html): the notes are in the address itself, after the #.
// Anyone can make such a link, so it's shown as text only, by the same code as Margin's notes.
(async () => {
  const $ = (id) => document.getElementById(id);
  const show = async () => {
    const at = location.hash;
    const doc = globalThis.MarginShareLink ? await MarginShareLink.open(at) : null;
    if (at !== location.hash) return; // another link was opened meanwhile
    const M = globalThis.MarginMd;
    const old = !M || !globalThis.DecompressionStream;
    if (!doc || old) {
      document.title = "Shared notes · Margin";
      $("title").textContent = old ? "Your browser is too old for this page" : at.length > 1 ? "This link is cut off" : "No notes in this link";
      $("sub").textContent = old ? "Update it, then open the link again." : "Ask for it again, and copy all of it.";
      $("by").hidden = true;
      $("list").textContent = "";
      return;
    }
    const { esc, line, md, dir } = M;
    document.title = `${doc.title} · Margin`;
    $("title").textContent = doc.title;
    $("sub").textContent = [doc.from, doc.day].filter(Boolean).join(" · ");
    $("by").hidden = false;
    $("list").innerHTML = doc.notes
      .map((f, i) => {
        const quote = f.quote ? `<div class="q"${dir(f.quote)}>${line(f.quote)}</div>` : "";
        const star = f.key ? ' <span class="star" title="Key idea">★</span>' : "";
        return `<section class="f"><h2${dir(f.title)}><span class="n">${i + 1}.</span> ${esc(f.title)}${star}</h2>${quote}<div class="ask"${dir(f.q)}>${esc(f.q)}</div><div class="a">${md(f.a)}</div></section>`;
      })
      .join("");
  };
  if (globalThis.MarginMd) MarginMd.dress(document);
  addEventListener("hashchange", () => (scrollTo(0, 0), show()));
  show();
})();
