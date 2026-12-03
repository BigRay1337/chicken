(function () {
  let performanceToggleKnown = false;
  let performanceEnabled = false;
  let cbDateNowChecked = true;
  let dateNowSettingKnown = false;
  let refreshPending = false;

  function setDateNow(enabled) {
    cbDateNowChecked = enabled;
    dateNowSettingKnown = true;

    window.postMessage({
      command: "setSpeedConfig",
      config: { cbDateNowChecked },
    });
  }

  function refreshAfterDateNowUpdate() {
    if (refreshPending) return;
    refreshPending = true;
    // Let the page-script receive the Date.now setting before navigation.
    window.setTimeout(() => window.location.reload(), 0);
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.command !== "setSpeedConfig") return;

    const config = data.config || {};

    if (typeof config.cbDateNowChecked === "boolean") {
      cbDateNowChecked = config.cbDateNowChecked;
      dateNowSettingKnown = true;
    }

    if (typeof config.cbPerformanceNowChecked !== "boolean") return;

    const enabled = config.cbPerformanceNowChecked;
    const wasKnown = performanceToggleKnown;
    const changed = wasKnown && enabled !== performanceEnabled;
    performanceToggleKnown = true;
    performanceEnabled = enabled;

    if (!wasKnown) {
      setDateNow(!enabled);
      return;
    }
    if (!changed) return;

    if (enabled) {
      // Performance ON: Date.now false, then refresh.
      setDateNow(false);
      refreshAfterDateNowUpdate();
    } else {
      // Performance OFF: Date.now true; do not refresh.
      refreshPending = false;
      setDateNow(true);
    }
  });

  window.postMessage({ command: "getSpeedConfig" });

  let touchStartX = null;
  let touchStartY = null;

  window.addEventListener("touchstart", (event) => {
    if (!event.touches || event.touches.length !== 1) {
      touchStartX = null;
      touchStartY = null;
      return;
    }

    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
  }, { passive: true });

  window.addEventListener("touchend", (event) => {
    if (touchStartX === null || touchStartY === null) return;
    if (!event.changedTouches || event.changedTouches.length !== 1) return;

    // Clear the start position before applying the action.
    touchStartX = null;
    touchStartY = null;

    // Zero-pixel threshold in either direction: taps and any swipe qualify.
    if (performanceEnabled) {
      setDateNow(false);
      refreshAfterDateNowUpdate();
    } else {
      // Performance OFF: set Date.now true; never refresh from a gesture.
      setDateNow(true);
    }
  }, { passive: true });
})();