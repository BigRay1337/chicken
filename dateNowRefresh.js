(function () {
  "use strict";

  const STATE_KEY = "__chicken_date_now_checked";
  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeNow = Date.now.bind(Date);
  let performanceToggleKnown = false;
  let performanceEnabled = false;
  let refreshPending = false;
  let touchActive = false;
  let lastGestureAt = -Infinity;

  function readSavedDateNow() {
    try {
      const saved = window.sessionStorage.getItem(STATE_KEY);
      return saved === "true" ? true : saved === "false" ? false : null;
    } catch (_) {
      return null;
    }
  }

  function setDateNow(enabled) {
    try {
      window.sessionStorage.setItem(STATE_KEY, String(enabled));
    } catch (_) {
      // The live page setting can still be applied if storage is unavailable.
    }

    window.postMessage({
      command: "setSpeedConfig",
      config: { cbDateNowChecked: enabled },
    });
  }

  function applyPerformanceState(enabled, shouldRefresh) {
    setDateNow(!enabled);
    if (enabled && shouldRefresh) {
      refreshAfterDateNowUpdate();
    } else if (!enabled) {
      refreshPending = false;
    }
  }

  function refreshAfterDateNowUpdate() {
    if (refreshPending) return;
    refreshPending = true;

    // Use the native timer captured before pageScript.js overrides timers.
    // This gives the Date.now setting time to reach pageScript before reload.
    nativeSetTimeout(() => window.location.reload(), 50);
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.command !== "setSpeedConfig") return;

    const config = data.config || {};
    if (typeof config.cbPerformanceNowChecked !== "boolean") return;

    const enabled = config.cbPerformanceNowChecked;
    const wasKnown = performanceToggleKnown;
    const changed = wasKnown && enabled !== performanceEnabled;
    performanceToggleKnown = true;
    performanceEnabled = enabled;

    // Defer until the current message dispatch finishes. Otherwise pageScript
    // can process this older settings message after our nested update and undo it.
    if (!wasKnown) {
      queueMicrotask(() => {
        const saved = readSavedDateNow();
        setDateNow(saved === null ? !enabled : saved);
      });
      return;
    }

    if (!changed) return;

    queueMicrotask(() => applyPerformanceState(enabled, true));
  });

  window.postMessage({ command: "getSpeedConfig" });

  function handleGesture() {
    const now = nativeNow();
    // A touch pointer commonly produces both pointerup and touchend.
    if (now - lastGestureAt < 350) return;
    lastGestureAt = now;

    if (performanceEnabled) {
      setDateNow(false);
      refreshAfterDateNowUpdate();
    } else {
      setDateNow(true);
    }
  }

  window.addEventListener("touchstart", (event) => {
    touchActive = !!(event.touches && event.touches.length === 1);
  }, { capture: true, passive: true });

  window.addEventListener("touchend", (event) => {
    if (!touchActive || !event.changedTouches || event.changedTouches.length !== 1) return;
    touchActive = false;
    handleGesture();
  }, { capture: true, passive: true });

  window.addEventListener("touchcancel", () => {
    touchActive = false;
  }, { capture: true, passive: true });

  window.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "touch") return;
    touchActive = false;
    handleGesture();
  }, { capture: true, passive: true });
})();