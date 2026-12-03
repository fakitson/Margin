// --markup=unknown for the ChatGPT and Gemini stand-ins: the same pages as if the site
// had renamed every class, attribute and element Margin knows (and relabelled its Send
// and Stop buttons). Margin has to find the chat box, send, and read the answer by shape.
// The same rewrite applies to the tests' own selectors, so they keep pointing at the
// same things. (Gemini's sidebar keeps its name: that's how the page side of Margin
// tells it from an answer, which is not what this checks.)
const CHATGPT = [
  ['<button type="button" aria-label="Send" id="send" style="display:none">Send</button>', '<button type="button" id="send" style="display:none">➤</button>'],
  ['aria-label="Stop"', 'aria-label="Stop streaming"'],
  ["'aria-label', 'Stop'", "'aria-label', 'Stop streaming'"],
  ["data-chatgpt-assistant-response", "data-x-turn"],
  ["data-response-body", "data-x-body"],
  ["data-user-message-bubble", "data-x-user"],
  ["data-conversation-role", "data-x-role"],
  ["data-composer-markdown", "data-x-ed"],
  ["data-final-response", "data-x-done"],
  ["data-chatgpt-composer", "data-x-composer"],
  ["data-thread-find-composer", "data-x-find"],
  ["ProseMirror", "Ed-x"],
];
const GEMINI = [
  ["Stop response", "Halt"], // no Stop button Margin could recognise: the answer ends when it stops changing
  ["Send message", "Go"],
  ["'stop'", "'x-halt'"],
  ["user-query", "x-query"],
  ["model-response", "x-answer"],
  ["message-content", "x-content"],
  ["message-actions", "x-actions"],
  ["response-container", "x-rc"],
  ["rich-textarea", "x-textarea"],
  ["input-area-v2", "x-input"],
  ["ql-editor", "x-editor"],
  ["ql-blank", "x-blank"],
  ["send-button", "x-btn"],
  ["markdown", "x-md"],
  ["data-math", "data-x-tex"],
  ["query-text", "x-qtext"],
  ["conversation-container", "x-turn"],
  ["infinite-scroller", "x-scroller"],
  ["chat-history", "x-history"],
];
const apply = (pairs) => (s) => pairs.reduce((a, [from, to]) => a.replaceAll(from, to), s);
export const markup = (process.argv.find((a) => a.startsWith("--markup=")) || "=known").split("=")[1];
// rewrite(siteName)(htmlOrSelector)
export const rewrite = (site) => (markup === "unknown" ? apply(site === "gemini" ? GEMINI : CHATGPT) : (s) => s);
