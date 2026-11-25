/**
 * Resonance Bridge: Zero-dependency theme, endpoint & deck-control sync for Soundboard submodule.
 * Shared protocol contract across all standalone Resonance module containers.
 */
(function initResonanceBridge(hooks) {
  window.__RESONANCE_PARENT_CONNECTED = false;

  const isEmbedded = () => Boolean(window.parent && window.parent !== window);

  const applyThemeTokens = (theme) => {
    if (!theme || typeof theme !== "object") return;
    const root = document.documentElement;
    for (const [token, value] of Object.entries(theme)) {
      if (token.startsWith("--") && typeof value === "string") {
        root.style.setProperty(token, value);
      }
    }
  };

  const applyEndpoints = (endpoints) => {
    if (!endpoints || typeof endpoints !== "object") return;
    window.__RESONANCE_ENDPOINTS = Object.assign(
      window.__RESONANCE_ENDPOINTS || {},
      endpoints
    );
  };

  if (typeof hooks?.onInit === "function") {
    hooks.onInit({ isEmbedded });
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;

    if (data.type === "RESONANCE_SYNC") {
      window.__RESONANCE_PARENT_CONNECTED = true;
      applyThemeTokens(data.theme);
      applyEndpoints(data.endpoints);
      if (data.agent && typeof data.agent === "object") {
        window.__RESONANCE_AGENT_STATE = data.agent;
      }
      if (typeof hooks?.onSync === "function") {
        hooks.onSync(data);
      }
      window.dispatchEvent(new CustomEvent("resonance:sync", { detail: data }));
      if (data.agent && typeof data.agent === "object") {
        window.dispatchEvent(new CustomEvent("resonance:agent_state", { detail: data.agent }));
      }
      return;
    }

    if (data.type === "RESONANCE_AGENT_STATE" && data.agent && typeof data.agent === "object") {
      window.__RESONANCE_PARENT_CONNECTED = true;
      window.__RESONANCE_AGENT_STATE = data.agent;
      window.dispatchEvent(new CustomEvent("resonance:agent_state", { detail: data.agent }));
      return;
    }

    if (typeof hooks?.onMessage === "function") {
      hooks.onMessage(data);
    }
  });

  if (isEmbedded()) {
    try {
      window.parent.postMessage({ type: "RESONANCE_MODULE_READY" }, "*");
    } catch (e) {}
  }
})((() => {
  const markEmbedded = () => {
    if (window.parent && window.parent !== window) {
      document.body?.classList.add("is-embedded");
      document.documentElement.classList.add("is-embedded");
    }
  };

  return {
    onInit() {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", markEmbedded);
      } else {
        markEmbedded();
      }
    },
    onSync(data) {
      markEmbedded();
      const endpoints = data.endpoints;
      if (endpoints && typeof endpoints === "object" && window.APP_STATE) {
        if (endpoints.bot) {
          window.APP_STATE.botWebhookUrl = endpoints.bot;
        }
        if (endpoints.videology) {
          window.APP_STATE.videologyUrl = endpoints.videology;
        }
      }
    },
    onMessage(data) {
      if (data.type === "RESONANCE_PANIC_STOP") {
        document.getElementById("panicStopBtn")?.click();
      } else if (data.type === "RESONANCE_SET_SEARCH") {
        const searchInp = document.getElementById("searchInput");
        if (searchInp && searchInp.value !== data.query) {
          searchInp.value = data.query || "";
          searchInp.dispatchEvent(new Event("input"));
        }
      } else if (data.type === "RESONANCE_TOGGLE_STACK") {
        document.getElementById("stackModeToggle")?.click();
      } else if (data.type === "RESONANCE_SET_VOLUME") {
        const volSlider = document.getElementById("masterVolSlider");
        if (volSlider && parseFloat(volSlider.value) !== data.volume) {
          volSlider.value = data.volume;
          volSlider.dispatchEvent(new Event("input"));
        }
      }
    }
  };
})());
