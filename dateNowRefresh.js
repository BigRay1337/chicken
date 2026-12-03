(function () {
  // Refresh exactly once when the Performance toggle changes from OFF to ON.
  // Turning it OFF never refreshes the game.
  let performanceToggleKnown = false;
  let performanceWasEnabled = false;

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.command !== "setSpeedConfig") return;

    const enabled = data.config?.cbPerformanceNowChecked;
    if (typeof enabled !== "boolean") return;

    if (!performanceToggleKnown) {
      performanceToggleKnown = true;
      performanceWasEnabled = enabled;
      return;
    }

    const wasEnabled = performanceWasEnabled;
    performanceWasEnabled = enabled;

    if (!wasEnabled && enabled) {
      window.location.reload();
    }
  });

  // Request the current settings so the initial state is known.
  window.postMessage({ command: "getSpeedConfig" });
})();
