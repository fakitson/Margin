// The Claude models you can pick for your notes ("" = whatever claude.ai uses for you): the one list
// for the settings, the chats and the websites. A new version of one: change its id here, that's all.
globalThis.MarginModels = (() => {
  const list = [
    { id: "", name: "Auto", hint: "Same as claude.ai" },
    { id: "claude-haiku-5-5", name: "Haiku", hint: "Fastest" },
    { id: "claude-sonnet-5-6", name: "Sonnet", hint: "Balanced" },
    { id: "claude-opus-5-6", name: "Opus", hint: "Thinks the deepest" },
  ];
  // Picked "Opus" a while ago? Then today's Opus, not the one of back then.
  const newest = (id) => {
    const kind = (/^claude-(\p{L}+)-/u.exec(id || "") || [])[1];
    return (kind && (list.find((m) => m.name.toLowerCase() === kind) || {}).id) || id || "";
  };
  return { list, newest };
})();
