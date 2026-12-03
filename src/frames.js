// Runs in the page itself (not Margin's isolated world), only on ChatGPT and Gemini.
// Margin's helper is a background tab, and browsers don't draw background tabs, so they
// never run the page's animation frames. ChatGPT and Gemini reveal an answer's text with
// such an animation, so in a background tab the last part of an answer only appeared once
// you looked at the tab, and Margin read it cut short. In Margin's helper tab only (the
// page carries data-margin-helper), the page's animation frames also
// run whenever Margin looks at the answer (a "margin-frame" event, a few times a second).
// Everywhere else nothing changes.
(() => {
  if (window.__marginFrames) return;
  window.__marginFrames = true;
  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window);
  const queued = new Map(); // id -> callback, waiting for a frame from either side
  const ours = () => document.documentElement.hasAttribute("data-margin-helper");
  const flush = () => {
    if (!queued.size) return;
    const due = [...queued];
    queued.clear();
    const t = performance.now();
    for (const [id, cb] of due) {
      caf(id);
      try {
        cb(t);
      } catch (e) {
        setTimeout(() => {
          throw e;
        });
      }
    }
  };
  // In the helper tab each frame request is kept twice: the browser's frame (if it ever
  // draws this tab) or Margin's, whichever comes first, runs it once.
  window.requestAnimationFrame = function requestAnimationFrame(cb) {
    if (!ours()) return raf(cb);
    const id = raf((t) => {
      if (!queued.delete(id)) return;
      cb(t);
    });
    queued.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = function cancelAnimationFrame(id) {
    queued.delete(id);
    caf(id);
  };
  document.addEventListener("margin-frame", flush);
})();
