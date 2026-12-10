"use strict";
(() => {
  // src/patch/subscribePageState.ts
  var MESSAGE_SOURCE = "@nmo-helper-state";
  function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function getQuestion(value) {
    if (!isRecord(value) || typeof value.stringContent !== "string" || !Array.isArray(value.answers) || !value.answers.length || value.type !== "single" && value.type !== "multi") return null;
    const variants = [];
    for (const answer of value.answers) {
      if (!isRecord(answer) || typeof answer.stringContent !== "string" || !answer.stringContent.trim()) return null;
      variants.push(answer.stringContent.trim());
    }
    return { question: value.stringContent.trim(), variants, isSingle: value.type === "single" };
  }
  function getQuestionState(value) {
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        return void 0;
      }
    }
    if (Array.isArray(value)) value = value[value.length - 1];
    if (!isRecord(value)) return void 0;
    if (Array.isArray(value.computedStates)) {
      const index = typeof value.currentStateIndex === "number" ? value.currentStateIndex : value.computedStates.length - 1;
      const entry = value.computedStates[index] ?? value.computedStates[value.computedStates.length - 1];
      value = isRecord(entry) ? entry.state : void 0;
    }
    if (!isRecord(value) || !isRecord(value.variantState)) return void 0;
    const { variant, currentQuestion } = value.variantState;
    if (!isRecord(variant) || variant.finishTime || !Array.isArray(variant.questions)) return null;
    const questions = variant.questions.map(getQuestion);
    const question = typeof currentQuestion === "number" && Number.isInteger(currentQuestion) ? questions[currentQuestion] : null;
    return {
      topic: typeof variant.title === "string" ? variant.title.trim() : null,
      question: question ?? null,
      questions: questions.filter((item) => item !== null)
    };
  }
  function installPageStateReceiver() {
    const pageWindow = window;
    if (pageWindow.__REDUX_DEVTOOLS_EXTENSION__) return;
    const publish = (state) => {
      const question = getQuestionState(state);
      if (question === void 0) return;
      window.__NMO_HELPER_STATE__ = question;
      window.postMessage({ source: MESSAGE_SOURCE, payload: question }, window.location.origin);
    };
    pageWindow.__REDUX_DEVTOOLS_EXTENSION__ = {
      send: (_action, state) => publish(state),
      connect: () => {
        let active = true;
        return {
          init: publish,
          send: (_action, state) => publish(state),
          subscribe: (listener) => {
            Promise.resolve().then(() => {
              if (active) listener({ type: "START" });
            });
          },
          unsubscribe: () => {
            active = false;
          },
          error: () => {
          }
        };
      }
    };
  }

  // src/patch/unlockPageInteractions.ts
  var STYLE_ID = "nmo-page-interaction-unlock-style";
  var INIT_FLAG = "__nmoPageInteractionUnlock";
  function unlockPageInteractions() {
    const win = window;
    if (win[INIT_FLAG]) return;
    win[INIT_FLAG] = true;
    injectSelectionStyle();
    document.addEventListener("contextmenu", stopPageHandler, { capture: true });
    document.addEventListener("copy", stopPageHandler, { capture: true });
    document.addEventListener("cut", stopPageHandler, { capture: true });
    document.addEventListener("paste", stopPageHandler, { capture: true });
    document.addEventListener("keydown", stopClipboardShortcutHandler, { capture: true });
    document.addEventListener("keypress", stopClipboardShortcutHandler, { capture: true });
    document.addEventListener("keyup", stopClipboardShortcutHandler, { capture: true });
  }
  function stopPageHandler(event) {
    if (isInsidePanel(event.target)) return;
    event.stopImmediatePropagation();
  }
  function stopClipboardShortcutHandler(event) {
    if (isInsidePanel(event.target)) return;
    if (!isClipboardShortcut(event)) return;
    event.stopImmediatePropagation();
  }
  function isClipboardShortcut(event) {
    const key = event.key.toLowerCase();
    return (event.ctrlKey || event.metaKey) && (key === "c" || key === "x" || key === "v" || key === "insert") || event.shiftKey && key === "insert";
  }
  function isInsidePanel(target) {
    return target instanceof Element && !!target.closest("#nmo-panel");
  }
  function injectSelectionStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
		body :not(#nmo-panel):not(#nmo-panel *) {
			-webkit-user-select: text !important;
			user-select: text !important;
			-webkit-touch-callout: default !important;
		}
	`;
    (document.head ?? document.documentElement).appendChild(style);
  }

  // src/patch.ts
  installPageStateReceiver();
  unlockPageInteractions();
})();
