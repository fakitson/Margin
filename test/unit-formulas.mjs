// Formulas in notes are always drawn as formulas, also when an AI (or its page) got them wrong:
//  - the signs around them lost, doubled, mixed up or never there: "(m\ddot q+kq=0)"
//  - every formula of test/formulas.mjs as ChatGPT's page leaves it when it doesn't typeset it
//  - the commands KaTeX hasn't got (\dv, \SI, \ce…), mean the right thing
//  - no raw TeX flashes by while an answer arrives
//  - prices, paths, code and ordinary brackets stay what they are
//  - files get every formula with its signs right, a list gets it as you'd type it
// No browser needed. Run: node test/unit-formulas.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { FORMULAS, COMMANDS } from "./formulas.mjs";

const ext = process.env.MARGIN_EXT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const R = String.raw;
const ok = (c, m, list = []) => {
  console.log(`${c ? "PASS" : "FAIL"}  ${m}${c ? "" : list.slice(0, 6).map((x) => `\n      ${x}`).join("")}`);
  if (!c) process.exitCode = 1;
};

// md.js the way a page has it: KaTeX, its chemistry, then Margin
const page = (katex = true) => {
  const ctx = vm.createContext({ console: { ...console, warn() {} }, URL, Intl, setTimeout, clearTimeout });
  ctx.globalThis = ctx.self = ctx;
  const files = [...(katex ? ["vendor/katex/katex.min.js", "vendor/katex/contrib/mhchem.min.js"] : []), "src/md.js"];
  for (const f of files) if (fs.existsSync(path.join(ext, f))) vm.runInContext(fs.readFileSync(path.join(ext, f), "utf8"), ctx);
  return ctx.MarginMd;
};
const M = page();

// What you see of an answer: ⟨TeX⟩ where a formula is drawn in its line, ⟦TeX⟧ on one of its own
const plainText = (html) => html.replace(/<\/(?:p|li|h4|td|tr)>|<br>/g, " ").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[\s\u200b]+/g, " ").trim();
const drawn = (html) => {
  const all = []; // [TeX, on a line of its own, its HTML]
  let rest = "";
  let from = 0;
  const open = /<span class="katex(-display)?" data-tex="([^"]*)"/g;
  for (let m; (m = open.exec(html)); ) {
    const span = /<(\/?)span\b[^>]*>/g;
    span.lastIndex = m.index;
    let deep = 0;
    do deep += span.exec(html)[0][1] === "/" ? -1 : 1;
    while (deep);
    rest += html.slice(from, m.index) + (m[1] ? ` ⟦${m[2]}⟧ ` : `⟨${m[2]}⟩`);
    all.push([m[2], !!m[1], html.slice(m.index, span.lastIndex).replace(/ data-tex="[^"]*"/, "")]);
    from = open.lastIndex = span.lastIndex;
  }
  return { all, text: plainText(rest + html.slice(from)) };
};
const seen = (s, live) => drawn(M.md(s, { note: true, live })).text;

// ---- the signs around it are gone, or wrong ----
const SLOPPY = [
  // a real answer from ChatGPT (Dec 23): its page hadn't typeset it
  [R`Because the Euler–Lagrange equation is (m\ddot q-(-kq)=0), and subtracting a negative becomes addition: (m\ddot q+kq=0). The spring's restoring force produces the negative sign in (\frac{\partial L}{\partial q}=-kq).`, R`Because the Euler–Lagrange equation is ⟨m\ddot q-(-kq)=0⟩, and subtracting a negative becomes addition: ⟨m\ddot q+kq=0⟩. The spring's restoring force produces the negative sign in ⟨\frac{\partial L}{\partial q}=-kq⟩.`],
  ["So we get\n\n[\nm\\ddot q + kq = 0\n]\n\nwhich is the harmonic oscillator.", R`So we get ⟦m\ddot q + kq = 0⟧ which is the harmonic oscillator.`],
  [R`[ \frac{\partial L}{\partial q} = -kq ]`, R`⟦\frac{\partial L}{\partial q} = -kq⟧`],
  // …then the single letters lost theirs too
  [R`Here (m) is the mass, (k) the spring constant and (\omega=\sqrt{k/m}) the frequency.`, R`Here ⟨m⟩ is the mass, ⟨k⟩ the spring constant and ⟨\omega=\sqrt{k/m}⟩ the frequency.`],
  [R`The mean (\mu) and the spread (\sigma) of the data (n = 5).`, R`The mean ⟨\mu⟩ and the spread ⟨\sigma⟩ of the data ⟨n = 5⟩.`],
  [R`(where \alpha is the angle)`, R`(where ⟨\alpha⟩ is the angle)`],
  // never any signs
  [R`The momentum is \frac{\partial L}{\partial \dot q} = m\dot q, so it grows with speed.`, R`The momentum is ⟨\frac{\partial L}{\partial \dot q} = m\dot q⟩, so it grows with speed.`],
  [R`\frac{d}{dt}\left(\frac{\partial L}{\partial \dot q}\right) = m\ddot q`, R`⟦\frac{d}{dt}\left(\frac{\partial L}{\partial \dot q}\right) = m\ddot q⟧`],
  [R`The angle \theta goes from 0 to 2\pi.`, R`The angle ⟨\theta⟩ goes from 0 to ⟨2\pi⟩.`],
  [R`An integral, \int_0^1 x^2 dx, is an area.`, R`An integral, ⟨\int_0^1 x^2 dx⟩, is an area.`],
  [R`The \alpha-helix. A \chi^2 test with \alpha = 0.05.`, R`The ⟨\alpha⟩-helix. A ⟨\chi^2⟩ test with ⟨\alpha = 0.05⟩.`],
  [R`Since (n-1)\sigma^2 is known, [\hat x, \hat p] = i\hbar holds.`, R`Since ⟨(n-1)\sigma^2⟩ is known, ⟨[\hat x, \hat p] = i\hbar⟩ holds.`],
  [R`Dabei ist \theta der Winkel und \omega = 2\pi f die Kreisfrequenz.`, R`Dabei ist ⟨\theta⟩ der Winkel und ⟨\omega = 2\pi f⟩ die Kreisfrequenz.`],
  [R`其中(\alpha)是角度，\beta 是速度。`, R`其中⟨\alpha⟩是角度，⟨\beta⟩ 是速度。`],
  // words in a formula, with a formula of their own in them
  [R`So $y = 2 \text{ when $a=1$}$ here, and $5 there.`, R`So ⟨y = 2 \text{ when $a=1$}⟩ here, and $5 there.`],
  [R`So \(y = 2 \text{ when \(a=1\)}\) here.`, R`So ⟨y = 2 \text{ when \(a=1\)}⟩ here.`],
  [R`Water is \ce{H2O}. It weighs \SI{5}{kg}.`, R`Water is ⟨\ce{H2O}⟩. It weighs ⟨\SI{5}{kg}⟩.`],
  // beside small words, lists and labels: those stay words
  [R`Per month it's (\alpha=\frac{r}{12}). It’s \alpha that matters, don't use \beta.`, R`Per month it's ⟨\alpha=\frac{r}{12}⟩. It’s ⟨\alpha⟩ that matters, don't use ⟨\beta⟩.`],
  [R`(A) \frac{1}{2} (B) \frac{1}{3} (C) 1`, R`(A) ⟨\frac{1}{2}⟩ (B) ⟨\frac{1}{3}⟩ (C) 1`],
  [R`a) (\alpha) b) (\beta)`, R`a) ⟨\alpha⟩ b) ⟨\beta⟩`],
  [R`The standard deviation (SD) \sigma, eq. (3) \alpha, Fig. 2 \beta, the 2nd \gamma and the n-th \delta.`, R`The standard deviation (SD) ⟨\sigma⟩, eq. (3) ⟨\alpha⟩, Fig. 2 ⟨\beta⟩, the 2nd ⟨\gamma⟩ and the n-th ⟨\delta⟩.`],
  [R`A 3D \vec{r}, the 'pi' \pi, and we call \omega_0 a "natural frequency".`, R`A 3D ⟨\vec{r}⟩, the 'pi' ⟨\pi⟩, and we call ⟨\omega_0⟩ a "natural frequency".`],
  [R`La valeur de l'\alpha. For thin films, (2nd\cos\theta = m\lambda).`, R`La valeur de l'⟨\alpha⟩. For thin films, ⟨2nd\cos\theta = m\lambda⟩.`],
  // spaces inside them, doubled, mixed up, one missing
  [R`The energy $ \frac{1}{2}mv^2 $ and $ x^2 $.`, R`The energy ⟨\frac{1}{2}mv^2⟩ and ⟨x^2⟩.`],
  [R`It is \\(x^2\\) here. Then \\[\\frac{a}{b}\\]`, R`It is ⟨x^2⟩ here. Then ⟦\frac{a}{b}⟧`],
  [R`The value \$\frac{a}{b}\$ is small.`, R`The value ⟨\frac{a}{b}⟩ is small.`],
  [R`So \(a+b=c$ holds, and $\frac{a}{b}\) too.`, R`So ⟨a+b=c⟩ holds, and ⟨\frac{a}{b}⟩ too.`],
];
{
  const off = SLOPPY.filter(([s, want]) => seen(s) !== want).map(([s, want]) => `is     ${seen(s)}\n      wanted ${want}`);
  ok(!off.length, `${SLOPPY.length} sentences with sloppy formulas: each formula drawn, nothing else${off.length ? `, ${off.length} aren't:` : ""}`, off);
}

// ---- between any two words of a sentence ----
{
  const PROSE = [
    "In the simple version it's just one line, and you don't have to read the whole answer again.", "Yes: a big part of what we call heat is only the motion of tiny things, so it isn't lost.",
    "The spring pulls back because it's stretched, which is why the minus sign shows up here.", "If you can't see why, try the case of a very long rod and let one end go.",
    "Das ist nicht so schwer, wie es aussieht, weil man nur die eine Seite sehen muss.", "C'est la même chose qu'avant, mais on n'a pas encore vu pourquoi il y a un signe.",
    "No es muy difícil, y así se ve por qué hay un signo menos en la ley.", "Non è la stessa cosa di prima, e per questo si usa una sola volta alla fine.",
    "Não é a mesma coisa, mas com um exemplo se vê que o sinal vem da mola.", "Het is niet zo moeilijk als het lijkt, want je hoeft maar één kant te zien.",
  ];
  const ITEMS = [[R`\alpha`], [R`\frac{PL}{4}`], ["x^{2}"], [R`(\alpha=\frac{r}{12})`, R`\alpha=\frac{r}{12}`], [R`(\sigma)`, R`\sigma`], [R`\ddot q + kq = 0`], [R`\omega_0`]];
  const off = [];
  let n = 0;
  for (const s of PROSE) {
    const words = s.split(" ");
    for (let i = 1; i < words.length; i++)
      for (const [raw, tex = raw] of ITEMS) {
        n++;
        const [a, b] = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
        const got = M.signed(`${a} ${raw} ${b}`);
        if (got !== `${a} $${tex}$ ${b}`) off.push(got);
      }
  }
  ok(!off.length, `a formula without its signs, put between any two words of ${PROSE.length} sentences in 7 languages (${n} spots): exactly that is drawn${off.length ? `, not at ${off.length}:` : ""}`, off);
}

// ---- what is no formula stays as it is ----
const STAYS = [
  "It costs $5 and $10 (see [1] and [2]).", "It costs $5 to $10, or $ 20 for two. R$ 5 + R$ 6.", "$x and $y are PHP variables, $_GET['a'] too.",
  R`The path is C:\Users\alpha\beta (not C:\temp\new).`, R`The share is \\server\folder\file, and ..\src\in\main.c.`, R`%APPDATA%\npm\bin`,
  R`Use a regex like \d+\s*\w to match (it works).`, R`The regex ^\s*(\w+)\s*=\s*(.*)$ finds a setting.`, R`Use \frac to write a fraction and \begin to start one.`, R`¯\_(ツ)_/¯ and \o/ and and\or`,
  "Press (a) for yes, (b) for no.", "In 1788 (Lagrange) and 1834 (Hamilton) it was written down.", "Force(s) and mass(es) (if any) are given.", "I ate (it was good) and left (at 5).", "Items: [a], [b] and [c]. The list [1, 2, 3] has three.",
  "f(x) = x and g(y) = 2y, F = ma", "snake_case and other_name (see file_name.txt), __init__", "2^10 is 1024 (about 10^3).", '{"a": 1, "b": [1, 2]} and if (a < b) { return c; }', "a and/or b, H_2O",
];
{
  const off = STAYS.filter((s) => drawn(M.md(s)).all.length || /class="tex-/.test(M.md(s, { live: true })));
  ok(!off.length, `${STAYS.length} ordinary sentences stay text: prices, paths, patterns, code, brackets`, off);
  const code = R`Write ${"`"}(\alpha)${"`"} or:` + "\n```tex\n\\frac{a}{b}\n```";
  ok(!drawn(M.md(code)).all.length, "code stays code, with TeX in it too");
}

// ---- every formula, as a page leaves it that doesn't typeset \( … \) ----
{
  // Its Markdown takes the \ away before every sign
  const eaten = (s) => s.replace(/\\([!-/:-@[-`{-~])/g, "$1");
  const html = (t) => t.replace(/^<span class="katex-display">([^]*)<\/span>$/, "$1");
  const off = [];
  let n = 0;
  for (const [t] of FORMULAS) {
    // (only a number: "(100%)" may be just that. |x| or ‖x‖ is lost for good)
    if (!/[A-Za-z]/.test(t) || /\\\|(?!.*_)/.test(t)) continue;
    for (const [where, s] of [["in a line", R`So the value is \(${t}\), as \(m\ddot q\) says.`], ["on its own", `So we get\n\n\\[\n${t}\n\\]\n\nwith \\(\\alpha\\).`]]) {
      n++;
      const want = drawn(M.md(s)).all[0];
      const got = drawn(M.md(eaten(s))).all;
      if (!got.some((g) => html(g[2]) === html(want[2]))) off.push(`${where}: ${t}\n      came as ${eaten(t)}\n      drawn   ${got.map((g) => g[0]).join("  ·  ") || "nothing"}`);
    }
  }
  ok(!off.length, `${n} formulas whose signs ChatGPT's page ate look the way they were meant${off.length ? `, ${off.length} don't:` : ""}`, off);
}

// Typed without a $: raised in a note's title too, and as real small signs where there's only text
{
  const is = ["Why x^2 grows, H_2O and 10^-3", "snake_1, a_b and `x^2`"].map((q) => `${M.line(q)} | ${M.plain(q)}`);
  const want = ["Why x<sup>2</sup> grows, H<sub>2</sub>O and 10<sup>-3</sup> | Why x² grows, H₂O and 10⁻³", "snake_1, a_b and `x^2` | snake_1, a_b and `x^2`"];
  ok(is.join() === want.join(), "x^2 and H_2O look right in titles and lists as well, names stay", is);
  const s = "So x^2 + 1 and 10^-3 m, e^(-x) too, v_1 and H_2O, C_6H_12O_6, Ca^2+ ions, x^{10} and e^-kt end";
  const raw = [...s].map((_, i) => M.md(s.slice(0, i + 1), { live: true, note: true }).replace(/ data-tex="[^"]*"/g, "")).filter((h) => /[\^_]/.test(h));
  ok(!raw.length, "...and never show half of one while the answer arrives", raw.slice(0, 3));
}
// Rows that lost a backslash, signs written for a web page, and plain TeX's matrices: drawn as what was meant
{
  const PAIRS = [
    [R`\begin{aligned} x &= 1 ${"\\"}${"\n"} y &= 2 \end{aligned}`, R`\begin{aligned} x &= 1 \\ y &= 2 \end{aligned}`],
    [R`\begin{aligned} x &= 1 \ y &= 2 \end{aligned}`, R`\begin{aligned} x &= 1 \\ y &= 2 \end{aligned}`],
    [R`\begin{bmatrix} 1 & 2 \ 3 & 4 \end{bmatrix}`, R`\begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix}`],
    [R`a &lt; b &gt; c`, R`a < b > c`],
    [R`\begin{cases} 1 &amp; x &gt; 0 \\ 0 &amp; x &lt; 0 \end{cases}`, R`\begin{cases} 1 & x > 0 \\ 0 & x < 0 \end{cases}`],
    [R`\pmatrix{a & b \cr c & d}`, R`\begin{pmatrix}a & b \\ c & d\end{pmatrix}`],
    [R`\begin{aligned} x &= 1\ \text{m} & y &= 2 \end{aligned}`, R`\begin{aligned} x &= 1\ \text{m} & y &= 2 \end{aligned}`],
  ];
  const look = (t) => M.md(`$$${t}$$`, { note: true }).replace(/ data-tex="[^"]*"/g, "");
  const off = PAIRS.filter(([bad, good]) => look(bad) !== look(good)).map(([bad]) => bad);
  ok(!off.length, `${PAIRS.length} with a lost \\, &lt; or \\pmatrix: each looks as it was meant`, off);
}
// ---- commands ----
{
  const off = COMMANDS.filter((t) => [false, true].some((d) => !/^<span class="katex/.test(M.tex(t, d, t)) || /cc0000/.test(M.tex(t, d, t))));
  ok(!off.length, `${COMMANDS.length} commands an AI writes are drawn, none as code or in red${off.length ? `, ${off.length} aren't:` : ""}`, off);
  const LOOKS = [
    [R`\dv{x}{t}`, "dtdx"], [R`\laplace\{f\}=F(s)`, "L{f}=F(s)"], [R`\ilaplace\{F\}`, "L−1{F}"], [R`\fdv{F}{g}`, "δgδF"], [R`\numrange{1}{5}`, "1to5"], [R`\qtyproduct{2 x 3}{\metre}`, "2×3m"], [R`\newcommand{\R}{\mathbf{R}} x\in\R`, "x∈R"], [R`\newcommand{\f}[2]{\frac{#1}{#2}} \f{a}{b}`, "ba"], [R`\pdv[2]{u}{x}`, "∂x2∂2u"], [R`\SI{9.81}{\meter\per\second\squared}`, "9.81m/s2"], [R`\qty{5}{\kilo\gram}`, "5kg"], [R`\abs{x-1}`, "∣x−1∣"], [R`\norm{v}`, "∥v∥"], [R`\braket{a}{b}`, "⟨a∣b⟩"],
    [R`\curl \vb{B}`, "∇×B"], [R`\div \vb{E}`, "∇⋅E"], [R`6 \div 2`, "6÷2"], [R`\Tr A`, "TrA"], [R`\nicefrac{1}{2}`, "1/2"], [R`\num{1.5e3}`, "1.5×103"], [R`20\celsius`, "20∘C"], [R`\cdotx`, "⋅x"], [R`\foo x`, "foox"],
    ["x^10", "x10"], ["40%", "40%"], ["F_max", "Fmax"], ["a -> b", "a→b"], ["f′(x) + f″(x)", "f′(x)+f′′(x)"], [R`\href{https://a.example}{here}`, "here"], [R`\text{a_b}`, "a_b"], [R`\begin{eqnarray} a &=& b \end{eqnarray}`, "a=b"], [R`x \defeq y`, "x:=y"],
  ];
  const wrong = LOOKS.map(([t, want]) => [t, plainText(M.tex(t, false, t)).replace(/ /g, ""), want]).filter(([, is, want]) => is !== want).map(([t, is, want]) => `${t}: is ${is}, wanted ${want}`);
  ok(!wrong.length, "...and mean what they should", wrong);
  const SAID = [
    [R`\ce{2H2 + O2 -> 2H2O}`, "2H₂ + O₂ → 2H₂O"], [R`\ce{SO4^2-}`, "SO₄²⁻"], [R`\dv{x}{t}`, "dx/dt"], [R`\pdv[2]{u}{x}`, "∂²u/∂x²"], [R`\SI{9.81}{\meter\per\second\squared}`, "9.81 m/s²"], [R`\abs{x-1}`, "|x - 1|"], [R`\ket{\psi}`, "|ψ⟩"], [R`\Tr A`, "Tr A"], [R`20\celsius`, "20°C"], [R`x \defeq y`, "x ≔ y"],
  ];
  const said = SAID.map(([t, want]) => [t, M.inWords(R`\(${t}\)`), want]).filter(([, is, want]) => is !== want).map(([t, is, want]) => `${t}: is ${is}, wanted ${want}`);
  ok(!said.length, "...in plain text as well", said);
}

// ---- while an answer arrives ----
{
  const RAW = /\\[A-Za-z()[\]]|\\$|[\^_]\{|\{,\}|(?:^| )\[ ?$/;
  const texts = [...SLOPPY.map(([s]) => s), ...FORMULAS.filter((_, i) => i % 5 === 0).flatMap(([t]) => [`So the value is \\(${t}\\), as said.\n\n\\[\n${t}\n\\]\n\nThat is it.`, `So the value is (${t}), as (m\\ddot q) says.`])];
  const off = [];
  let n = 0;
  let slowest = 0;
  for (const s of texts) {
    for (let k = 1; k <= s.length; k++, n++) {
      const t0 = performance.now();
      const now = seen(s.slice(0, k), true);
      slowest = Math.max(slowest, performance.now() - t0);
      if (RAW.test(now.replace(/⟨[^⟩]*⟩|⟦[^⟧]*⟧/g, "◆"))) {
        off.push(`after "…${s.slice(Math.max(0, k - 30), k)}" you see "…${now.slice(-40)}"`);
        break;
      }
    }
  }
  ok(!off.length, `${texts.length} answers letter by letter (${n} steps): never any raw TeX${off.length ? `, but in ${off.length}:` : ""}`, off);
  ok(slowest < 60, `...and no step takes long (the slowest ${slowest.toFixed(1)} ms)`);
}

// ---- files, lists, and a page without KaTeX ----
{
  const s = "The value (m\\ddot q+kq=0), $x^2$ and `(\\alpha)` cost $5.\n\n[\n\\frac{a}{b}\n]";
  const file = M.signed ? M.signed(s) : "(none)";
  ok(file === "The value $m\\ddot q+kq=0$, $x^2$ and `(\\alpha)` cost $5.\n\n$$\\frac{a}{b}$$", `in a file every formula has its signs, code and prices are left alone (${JSON.stringify(file)})`);
  ok(M.plain(R`What is (m\ddot q) here?`).normalize("NFC") === "What is mq̈ here?".normalize("NFC"), `in a list it reads as you'd type it (${M.plain(R`What is (m\ddot q) here?`)})`);
  const bare = plainText(page(false).md(R`It is \(\delta = \frac{PL^3}{3EI}\).`));
  ok(bare === "It is δ = PL³/(3EI).", `where KaTeX couldn't load it's still readable (${bare})`);
}

// ---- an AI's own shorthand, made up in one formula and used in the next ----
{
  const texs = (s, o) => [...M.md(s, { ...o, tex: (t) => `⟪${t}⟫` }).replace(/<[^>]+>/g, "").matchAll(/⟪([^⟫]*)⟫/g)].map((m) => m[1].replace(/&gt;/g, ">")).join(" | ");
  const SHORT = [
    [R`Let $\newcommand{\R}{\mathbb{R}}$ x be real: $x \in \R$ and $\R^2$.`, R`x \in \mathbb{R} | \mathbb{R}^2`],
    [R`$$\newcommand{\norm}[1]{\lVert #1 \rVert} \norm{x} = 1$$ so $\norm{x+y} \le \norm x$.`, R`\lVert x \rVert = 1 | \lVert x+y \rVert \le \lVert x \rVert`],
    [R`\(\def\eps{\varepsilon}\) then \(\eps > 0\)`, R`\varepsilon > 0`],
    ["\\newcommand{\\E}{\\mathbb{E}}\n\\newcommand{\\Var}{\\operatorname{Var}}\n\nIt is $\\E[X]$ and $\\Var X$.", R`\mathbb{E}[X] | \operatorname{Var} X`],
    [R`$\DeclareMathOperator{\tr}{tr} \tr A$ and $\tr B$`, R`\operatorname{tr} A | \operatorname{tr} B`],
    [R`$\newcommand{\a}{x+1}\newcommand{\b}{\a^2}$ is $e^\a$, $\frac\a\b$`, R`e^{x+1} | \frac{x+1}{x+1^2}`],
    [R`$\newcommand{\v}[2][n]{(#2_1, \dots, #2_#1)} \v{x} = \v[k]{y}$`, R`(x_1, \dots, x_n) = (y_1, \dots, y_k)`],
  ];
  const off = SHORT.map(([s, want]) => [s, texs(s), want]).filter(([, got, want]) => got.trim() !== want).map((x) => x.join("\n        "));
  ok(!off.length, `${SHORT.length} answers with a shorthand of their own: it's written out in every formula`, off);
  const flash = [];
  for (const [s] of SHORT)
    for (let i = 1; i <= s.length; i++) {
      const seen = plainText(M.md(s.slice(0, i), { live: true }).replace(/<annotation[^]*?<\/annotation>/g, "")); // (what you see)
      if (/\\|newcommand|mathbb|\u0003/.test(seen)) flash.push(`${s.slice(0, i)} → ${seen}`);
    }
  ok(!flash.length, "...and none of it flashes by while the answer arrives", flash);
  ok(plainText(M.md("Write `\\newcommand{\\R}{x}` first.")) === R`Write \newcommand{\R}{x} first.`, "...one in code stays as it is");
}

// ---- hostile input ----
{
  const many = (s, n) => s.repeat(n);
  const HOSTILE = [
    many("HCNO", 20000) + "x_1", many("A1", 30000) + "^+z", many("x^", 30000), many("x^(", 20000), many("_1", 30000),
    R`$\def\x{\x\x}\x$ $\x$`, R`$\def\a{\b\b}\def\b{\a\a}\a$`, `$${"abcdefghijklmnopqrst".split("").map((c, i, all) => `\\def\\${c}{\\${all[i + 1] || "z"}\\${all[i + 1] || "z"}}`).join("")}\\a$`, many("\\def\\x{", 2000), many("\\newcommand{\\x}{1}", 1500) + many("\\x ", 3000),
    many("\\(", 2000), many("\\[", 2000), many("(", 4000), many("$", 4001), many("\\frac", 3000), many("\\frac{", 3000), many("\\frac{", 900) + "x" + many("}{y}", 900), many("\\hat{", 1400) + "x" + many("}", 1400), `$${many("\\hat{", 9000)}x${many("}", 9000)}$`, `$${many("\\foo{", 1400)}x${many("}", 1400)}$`,
    many("(\\alpha ", 1500), many("(\\alpha ", 300) + many(")", 300), many("x_{", 2000), many("\\left(", 1500), many("[ \\alpha = ", 1200), many("\\begin{a}", 1500), many("|\\alpha|", 3000), many("\\{\\alpha", 2000), many("(", 600) + "\\alpha" + many(")", 600), `$${many("\\ce{", 1500)}$`, many("\\alpha = \\beta\n", 3000), many("*a*{", 2500), many("\\text{", 2000),
  ];
  const off = [];
  for (const s of HOSTILE)
    for (const [what, f] of [["note", () => M.md(s)], ["arriving", () => M.md(s, { live: true })], ["quote", () => M.line(s)], ["list", () => M.plain(s)], ["file", () => M.signed(s)]]) {
      const t0 = performance.now();
      try {
        f();
      } catch (e) {
        off.push(`${s.slice(0, 20)}… (${what}): ${e}`);
      }
      const ms = performance.now() - t0;
      if (ms > 1000) off.push(`${s.slice(0, 20)}… (${what}): ${Math.round(ms)} ms`);
    }
  ok(!off.length, `${HOSTILE.length} endless or hostile ones: never an error, never a wait`, off);
}
