(function () {
  // Performance ON refreshes once on the OFF -> ON transition.
  // A zero-pixel touch (tap) alternates Date.now false/true without refreshing.
  let performanceToggleKnown = false;
  let performanceWasEnabled = false;
  let cbDateNowChecked = true;
  let dateNowSettingKnown = false;

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.command !== "setSpeedConfig") return;

    const config = data.config || {};

    if (typeof config.cbPerformanceNowChecked === "boolean") {
      const enabled = config.cbPerformanceNowChecked;

      if (!performanceToggleKnown) {
        performanceToggleKnown = true;
        performanceWasEnabled = enabled;
      } else {
        const wasEnabled = performanceWasEnabled;
        performanceWasEnabled = enabled;

        if (!wasEnabled && enabled) {
          window.location.reload();
          return;
        }
      }
    }

    if (typeof config.cbDateNowChecked === "boolean") {
      cbDateNowChecked = config.cbDateNowChecked;
      dateNowSettingKnown = true;
    }
  });

  function toggleDateNow() {
    cbDateNowChecked = dateNowSettingKnown ? !cbDateNowChecked : false;
    dateNowSettingKnown = true;

    window.postMessage({
      command: "setSpeedConfig",
      config: { cbDateNowChecked },
    });
  }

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

    const endX = event.changedTouches[0].clientX;
    const endY = event.changedTouches[0].clientY;
    const deltaX = endX - touchStartX;
    const deltaY = endY - touchStartY;

    touchStartX = null;
    touchStartY = null;

    // Exactly zero movement: treat as a tap and alternate Date.now.
    if (deltaX === 0 && deltaY === 0) {
      toggleDateNow();
    }
  }, { passive: true });
})();
