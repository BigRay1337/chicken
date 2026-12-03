(function () {
  const SWIPE_THRESHOLD_PX = 0;
  const SWIPE_DELAY_MS = 0;

  let cbDateNowChecked = true;
  let cbPerformanceNowChecked = false;

  function setDateNowChecked(enabled) {
    cbDateNowChecked = enabled;

    window.postMessage({
      command: "setSpeedConfig",
      config: {
        cbDateNowChecked: enabled,
      },
    });
  }

  window.addEventListener("message", (event) => {
    if (!event.data) return;

    if (event.data.command !== "setSpeedConfig") return;

    const config = event.data.config || {};

    if (typeof config.cbDateNowChecked === "boolean") {
      cbDateNowChecked = config.cbDateNowChecked;
    }

    if (typeof config.cbPerformanceNowChecked === "boolean") {
      cbPerformanceNowChecked = config.cbPerformanceNowChecked;

      // Performance OFF always restores normal Date.now behavior.
      if (!cbPerformanceNowChecked && !cbDateNowChecked) {
        setDateNowChecked(true);
      }
    }
  });

  window.postMessage({ command: "getSpeedConfig" });

  let swipeStartX = null;
  let swipeStartY = null;

  window.addEventListener("touchstart", (event) => {
    if (!event.touches || event.touches.length !== 1) return;

    swipeStartX = event.touches[0].clientX;
    swipeStartY = event.touches[0].clientY;
  }, { passive: true });

  window.addEventListener("touchend", (event) => {
    if (swipeStartX === null || swipeStartY === null) return;
    if (!event.changedTouches || event.changedTouches.length !== 1) return;

    const endX = event.changedTouches[0].clientX;
    const endY = event.changedTouches[0].clientY;
    const deltaX = endX - swipeStartX;
    const deltaY = endY - swipeStartY;

    swipeStartX = null;
    swipeStartY = null;

    // Only an upward movement is accepted; the minimum is 0 pixels.
    if (
      deltaY >= -SWIPE_THRESHOLD_PX ||
      Math.abs(deltaX) > Math.abs(deltaY)
    ) {
      return;
    }

    // Performance OFF: do not refresh and keep Date.now enabled.
    if (!cbPerformanceNowChecked) {
      if (!cbDateNowChecked) setDateNowChecked(true);
      return;
    }

    // Performance ON: disable Date.now, then refresh immediately.
    setTimeout(() => {
      setDateNowChecked(false);
      window.location.reload();
    }, SWIPE_DELAY_MS);
  }, { passive: true });

  window.addEventListener("touchcancel", () => {
    swipeStartX = null;
    swipeStartY = null;
  }, { passive: true });
})();
