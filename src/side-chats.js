// Claude: the chats Margin asks in ("✎ Margin notes"), beside the one you're in: which one a question
// goes to, and whose turn it is. (Websites: claude-proxy.js, with the same chats.)
// now(): the chat you're in, { st, key }; change(): changes what's stored of another one.
window.MarginSideChats = {
  create({ API, HERE, now, isChatId, saveSoon, change, goesOn, meanwhile, apiSend }) {
    // One side chat per main chat, even when two questions are asked at once.
    // (st, key: the chat that asked, even if you switch chats while this runs)
    function ensureSideConversation(st = now().st, key = now().key) {
      // (outside a Project, only an incognito one: a chat's own "✎ Margin notes" from before it
      // stays with that chat's older notes, and the next note goes to the incognito one)
      if (st.sideConvId && (st.sideProject || st.sideSlot === "_i" || API.isIncognito(st.sideConvId))) return Promise.resolve(st.sideConvId);
      if (!st.sidePromise) st.sidePromise = createSideConversation(st, key).finally(() => (st.sidePromise = null));
      return st.sidePromise;
    }
    // Side chats don't pile up in your history: every note in the same Claude Project (or
    // every note outside any project) shares ONE side chat, "✎ Margin notes", each note
    // its own branch of it. Notes made before keep the side chat they had. Outside a Project
    // it's an incognito chat, which claude.ai keeps out of your chat list altogether (slot "_i";
    // "_" was the normal one Margin used before).
    // claude.ai writes one answer at a time per chat, so while that chat is busy with another
    // note's answer, a new note goes to a spare one ("✎ Margin notes 2"), made once and reused.
    const SHARED = "sideChats"; // storage: { [projectUuid, or "_i" outside a Project, plus "~n" for spares]: conversation uuid }
    const sharedSlot = (project, n) => `${(project && project.uuid) || "_i"}${n ? `~${n}` : ""}`;
    async function sharedSide(project, n) {
      try {
        const r = await chrome.storage.local.get(SHARED);
        return (r[SHARED] || {})[sharedSlot(project, n)] || null;
      } catch {
        return null;
      }
    }
    // Is any side chat saved at all (for any Project)?
    async function hasSharedSide() {
      try {
        const r = await chrome.storage.local.get(SHARED);
        return Object.keys(r[SHARED] || {}).length > 0;
      } catch {
        return true; // can't tell: don't look early
      }
    }
    async function setSharedSide(project, id, n) {
      try {
        const r = await chrome.storage.local.get(SHARED);
        const all = r[SHARED] || {};
        if (id) all[sharedSlot(project, n)] = id;
        else delete all[sharedSlot(project, n)];
        await chrome.storage.local.set({ [SHARED]: all });
      } catch {}
    }
    // The side chat was deleted in claude.ai: forget it everywhere, so the next note makes a new one.
    async function dropSide(id, st) {
      if (!id) return;
      if (st.sideConvId === id) st.sideConvId = null;
      try {
        const r = await chrome.storage.local.get(SHARED);
        const all = r[SHARED] || {};
        for (const k of Object.keys(all)) if (all[k] === id) delete all[k];
        await chrome.storage.local.set({ [SHARED]: all });
      } catch {}
    }
    async function createSideConversation(st, key) {
      // the side chat goes into the same Project as the chat you're studying [margin:projects]
      const projectP = isChatId(key) ? API.projectOf(key).catch(() => null) : Promise.resolve(null);
      // No side chat saved on this computer yet (Margin's first note here): look for a
      // "✎ Margin notes" chat you already have while the project is looked up, not after.
      if (API.recentConversations && !(await hasSharedSide())) API.recentConversations().catch(() => {});
      const project = await projectP;
      let id = await sharedSide(project);
      st.sideOutside = false;
      if (!id) {
        const made = await API.createConversation("✎ Margin notes", { projectUuid: project && project.uuid, reuse: true, detail: true, incognito: !project });
        id = made.id;
        // claude.ai wouldn't make it in your Project: these notes are answered outside it (and say
        // so). That chat isn't kept for the Project, so the chat's next visit tries the Project again.
        if (project && !made.inProject) st.sideOutside = true;
        else await setSharedSide(project, id);
      }
      // claude.ai didn't say which Project the chat is in, if any: this one will do for now, and the
      // next note looks again (kept, every later note would miss the Project's files)
      if (project === undefined) return id;
      st.sideConvId = id;
      st.sideProject = project;
      st.sideSlot = project ? undefined : "_i";
      if (st.sideOutside) return id;
      if (st === now().st) saveSoon();
      else if (key && key !== HERE) change(key, (s) => Object.assign(s, { sideConvId: id, sideProject: project, sideSlot: project ? undefined : "_i" })).catch(() => {});
      return id;
    }
    // Side chats an answer is arriving in (from this tab), and the ones claude.ai said were busy.
    const taken = new Set(); // conv ids
    const busyUntil = new Map(); // conv id -> time
    const isBusy = (id) => taken.has(id) || (busyUntil.get(id) || 0) > Date.now();
    const SPARES = 2;
    const spareMaking = new Map(); // slot -> promise
    const noSpare = new Map(); // slot -> time: claude.ai didn't make it, so it isn't asked to again before
    function spareSide(n, st) {
      const project = st.sideProject || null;
      const slot = sharedSlot(project, n);
      if ((noSpare.get(slot) || 0) > Date.now()) return Promise.resolve(null);
      if (!spareMaking.has(slot))
        spareMaking.set(slot, (async () => {
          let id = await sharedSide(project, n);
          if (!id) {
            const made = await API.createConversation(`✎ Margin notes ${n + 1}`, { projectUuid: project && project.uuid, reuse: true, detail: true, incognito: !project });
            if (project && !made.inProject) return null; // no spare outside your Project: wait for the main one
            id = made.id;
            await setSharedSide(project, id, n);
          }
          return id;
        })()
          .catch(() => null)
          .then((id) => (spareMaking.delete(slot), id || (noSpare.set(slot, Date.now() + 5 * 60e3), null))));
      return spareMaking.get(slot);
    }
    // A question has a side chat to itself until its answer is there. When all are busy, it waits for
    // its turn, first come, first served: nothing goes wrong and there's nothing to press.
    const PATIENCE = 10 * 60e3; // (someone else keeps them all busy: said only after that)
    const line = []; // the questions that wait: { main } (each Project has side chats of its own)
    const bells = []; // who's woken when one may be free
    const ring = () => bells.splice(0).forEach((go) => go());
    async function takeSide(st, key, turn, signal, till, first) {
      const me = { main: await ensureSideConversation(st, key) };
      const since = Date.now();
      let told = false;
      line[first ? "unshift" : "push"](me);
      signal.addEventListener("abort", ring, { once: true });
      try {
        for (;;) {
          goesOn(signal);
          if (line.find((w) => w.main === me.main) === me)
            for (let n = 0; n <= SPARES; n++) {
              const id = n ? await spareSide(n, st) : me.main;
              if (id && !isBusy(id)) return taken.add(id), id;
            }
          if (Date.now() > till) throw Object.assign(new Error("every side chat is busy"), { status: 409, waited: true });
          if (Date.now() - since > 400) (told = true), meanwhile.now(turn, "line");
          await new Promise((go) => (bells.push(go), setTimeout(go, 500)));
        }
      } finally {
        if (told) meanwhile.now(turn, "ask");
        line.splice(line.indexOf(me), 1);
        ring();
      }
    }

    // Sends into one side chat, which is this question's alone until its answer is there.
    async function sendIn(id, opts, note) {
      taken.add(id);
      try {
        const res = await apiSend({ ...opts, convId: id }, note);
        busyUntil.delete(id);
        return res;
      } catch (e) {
        e.sent = true; // (it came as far as your question)
        if (e.status === 409) busyUntil.set(id, Date.now() + (busyUntil.has(id) ? 6000 : 3000)); // busy, maybe from another tab
        throw e;
      } finally {
        taken.delete(id);
        ring();
      }
    }

    return { ensureSideConversation, isBusy, sendIn, PATIENCE, takeSide, dropSide };
  },
};
