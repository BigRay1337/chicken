// Detect the game's upward-swipe refresh gesture. Keep Date.now enabled while
// the refresh produces network/DOM activity, then disable it after requests
// finish and the page has been quiet. This does not reload the browser tab.
(function () {
  const SWIPE_UP_THRESHOLD_PX = 0;
  const QUIET_WINDOW_MS = 750;
  const MIN_REFRESH_WINDOW_MS = 750;
  const CHECK_INTERVAL_MS = 50;
  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeDateNow = Date.now.bind(Date);
  const nativeFetch = typeof window.fetch === "function"
    ? window.fetch.bind(window)
    : null;
  const NativeXHR = window.XMLHttpRequest;

  let latestConfig = null;
  const DATE_NOW_RELEASE_PENDING_KEY = "__chicken_date_now_release_pending";
  let dateNowReleasePending = false;
  try {
    dateNowReleasePending = sessionStorage.getItem(DATE_NOW_RELEASE_PENDING_KEY) === "1";
  } catch (error) {
    // Session storage may be unavailable in restricted browsing contexts.
  }
  let rafRefreshPending = false;
  let refreshPageLoaded = document.readyState === "complete";
  const RAF_REFRESH_SESSION_KEY = "__chicken_raf_refresh_pending";
  const PERFORMANCE_REFRESH_SESSION_KEY = "__chicken_performance_refresh_pending";
  let performanceRefreshPending = false;
  try {
    rafRefreshPending = sessionStorage.getItem(RAF_REFRESH_SESSION_KEY) === "1";
    if (rafRefreshPending) sessionStorage.removeItem(RAF_REFRESH_SESSION_KEY);
    performanceRefreshPending =
      sessionStorage.getItem(PERFORMANCE_REFRESH_SESSION_KEY) === "1";
  } catch (error) {
    // Session storage may be unavailable in restricted browsing contexts.
  }

  function setRequestAnimationFrameEnabled(enabled) {
    if (!latestConfig) return;
    const nextConfig = Object.assign({}, latestConfig, {
      cbRequestAnimationFrameChecked: enabled
    });
    latestConfig = nextConfig;
    window.postMessage({ command: "setSpeedConfig", config: nextConfig }, "*");
  }

  let touchStartY = null;
  let refreshCheckActive = rafRefreshPending;
  let refreshActivitySeen = rafRefreshPending;
  let pendingRequests = 0;
  let refreshStartedAt = rafRefreshPending ? nativeDateNow() : 0;
  let lastActivityAt = refreshStartedAt;
  let domObserver = null;
  let pageLoadSeen = document.readyState === "complete";

  function markActivity() {
    if (!refreshCheckActive) return;
    refreshActivitySeen = true;
    lastActivityAt = nativeDateNow();
  }

  window.addEventListener("load", function () {
    pageLoadSeen = true;
    markActivity();
  }, { once: true });

  document.addEventListener("readystatechange", function () {
    if (document.readyState === "complete") {
      pageLoadSeen = true;
      markActivity();
    }
  });

  if (nativeFetch) {
    window.fetch = function () {
      pendingRequests += 1;
      markActivity();
      let request;
      try {
        request = nativeFetch.apply(this, arguments);
      } catch (error) {
        pendingRequests = Math.max(0, pendingRequests - 1);
        markActivity();
        throw error;
      }
      return request.then(
        function (response) {
          pendingRequests = Math.max(0, pendingRequests - 1);
          markActivity();
          return response;
        },
        function (error) {
          pendingRequests = Math.max(0, pendingRequests - 1);
          markActivity();
          throw error;
        }
      );
    };
  }

  if (NativeXHR && NativeXHR.prototype) {
    const originalOpen = NativeXHR.prototype.open;
    const originalSend = NativeXHR.prototype.send;

    NativeXHR.prototype.open = function () {
      this.__dateNowRefreshTracked = false;
      return originalOpen.apply(this, arguments);
    };

    NativeXHR.prototype.send = function () {
      if (!this.__dateNowRefreshTracked) {
        this.__dateNowRefreshTracked = true;
        pendingRequests += 1;
        markActivity();

        const finish = () => {
          if (!this.__dateNowRefreshTracked) return;
          this.__dateNowRefreshTracked = false;
          pendingRequests = Math.max(0, pendingRequests - 1);
          markActivity();
        };

        this.addEventListener("loadend", finish, { once: true });
        this.addEventListener("error", finish, { once: true });
        this.addEventListener("abort", finish, { once: true });
      }

      try {
        return originalSend.apply(this, arguments);
      } catch (error) {
        if (this.__dateNowRefreshTracked) {
          this.__dateNowRefreshTracked = false;
          pendingRequests = Math.max(0, pendingRequests - 1);
          markActivity();
        }
        throw error;
      }
    };
  }

  function observePage() {
    if (domObserver || !document.documentElement) return;
    domObserver = new MutationObserver(function () {
      markActivity();
    });
    domObserver.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true
    });
  }

  // Observe DOM activity only while a refresh is pending/being monitored.
  // This avoids a permanent MutationObserver on normal gameplay.
  if (rafRefreshPending) {
    if (document.documentElement) {
      observePage();
    } else {
      document.addEventListener("DOMContentLoaded", observePage, { once: true });
    }
  }

  window.addEventListener("message", function (event) {
    const data = event && event.data;
    if (data && data.command === "setSpeedConfig" && data.config) {
      const previousConfig = latestConfig;
      latestConfig = data.config;

      // Turning Performance ON triggers an immediate game refresh only.
      // It does not change Date.now or set the swipe-release flag.
      const performanceJustEnabled =
        previousConfig &&
        !Boolean(previousConfig.cbPerformanceNowChecked) &&
        Boolean(latestConfig.cbPerformanceNowChecked);
      if (performanceJustEnabled && !refreshCheckActive) {
        rafRefreshPending = true;
        performanceRefreshPending = true;
        refreshPageLoaded = false;
        try {
          sessionStorage.setItem(RAF_REFRESH_SESSION_KEY, "1");
          sessionStorage.setItem(PERFORMANCE_REFRESH_SESSION_KEY, "1");
        } catch (error) {
          // Immediate reload still works if session storage is unavailable.
        }
        window.location.reload();
        return;
      }

      // Carry the swipe release across this one document reload only. Later
      // Performance-toggle changes are always allowed to control Date.now.
      if (dateNowReleasePending) {
        dateNowReleasePending = false;
        try {
          sessionStorage.removeItem(DATE_NOW_RELEASE_PENDING_KEY);
        } catch (error) {
          // The current document still receives the unchecked config.
        }
        latestConfig = Object.assign({}, latestConfig, {
          speed: 0,
          cbDateNowChecked: false
        });
        window.postMessage({ command: "setSpeedConfig", config: latestConfig }, "*");
      }
      if (rafRefreshPending) {
        // Keep RAF unfrozen during document initialization. Enable it only
        // after load, including when the config arrives after the load event.
        setRequestAnimationFrameEnabled(refreshPageLoaded);
      }
    }
  });

  window.addEventListener("load", function () {
    refreshPageLoaded = true;
    if (rafRefreshPending) {
      setRequestAnimationFrameEnabled(false);
      // Begin checking on the refreshed document, not the document that
      // received the swipe (which is replaced by location.reload()).
      refreshCheckActive = true;
      refreshActivitySeen = true;
      refreshStartedAt = nativeDateNow();
      lastActivityAt = refreshStartedAt;
      nativeSetTimeout(checkRefreshCompletion, CHECK_INTERVAL_MS);
    }
  }, { once: true });

  window.addEventListener("touchstart", function (event) {
    if (!event.touches || event.touches.length !== 1) {
      touchStartY = null;
      return;
    }
    touchStartY = event.touches[0].clientY;
  }, { capture: true, passive: true });

  // Bubble phase lets the game's touchend handler initiate its refresh first.
  window.addEventListener("touchend", function (event) {
    if (touchStartY === null || !event.changedTouches || !event.changedTouches.length) {
      touchStartY = null;
      return;
    }

    const swipeUpDistance = touchStartY - event.changedTouches[0].clientY;
    touchStartY = null;

    if (
      swipeUpDistance < SWIPE_UP_THRESHOLD_PX ||
      refreshCheckActive ||
      !latestConfig
    ) {
      return;
    }

    // Record any upward movement (0 px minimum threshold). RAF stays unfrozen during document loading,
    // is enabled after the refreshed document's load event and stays enabled
    // when refresh activity has settled.
    rafRefreshPending = true;
    refreshPageLoaded = false;
    try {
      sessionStorage.setItem(DATE_NOW_RELEASE_PENDING_KEY, "1");
      sessionStorage.setItem(RAF_REFRESH_SESSION_KEY, "1");
    } catch (error) {
      // The current-page enable still works if session storage is unavailable.
    }

    if (latestConfig) {
      // A tap (0 px movement) or upward swipe explicitly releases the
      // Date.now freeze. Keep the configured speed at zero.
      window.postMessage({ command: "releaseDateNowFreeze" }, "*");
      const swipeConfig = Object.assign({}, latestConfig, {
        speed: 0,
        cbDateNowChecked: false,
        cbRequestAnimationFrameChecked: false
      });
      latestConfig = swipeConfig;
      window.postMessage({ command: "setSpeedConfig", config: swipeConfig }, "*");
    }

    // A tap (0 px movement) or any upward swipe releases the Date.now
    // freeze; this gesture does not depend on the timeout checkbox.
    refreshCheckActive = true;
    observePage();
    nativeSetTimeout(function () {
      window.location.reload();
    }, 50);

    refreshActivitySeen = false;
    refreshStartedAt = nativeDateNow();
    lastActivityAt = refreshStartedAt;

    // Let the current touch event dispatch finish before checking for refresh
    // activity. If the document is still loading, wait for its load event too.
    nativeSetTimeout(checkRefreshCompletion, 0);
  }, { capture: false, passive: true });

  function checkRefreshCompletion() {
    if (!refreshCheckActive) return;

    const now = nativeDateNow();
    const minimumRefreshWindowPassed = now - refreshStartedAt >= MIN_REFRESH_WINDOW_MS;
    const quietLongEnough = now - lastActivityAt >= QUIET_WINDOW_MS;
    const documentLoaded = pageLoadSeen || document.readyState === "complete";

    if (
      minimumRefreshWindowPassed &&
      documentLoaded &&
      refreshActivitySeen &&
      pendingRequests === 0 &&
      quietLongEnough
    ) {
      // At the end of the game refresh, briefly disable RAF and immediately
      // re-enable it so the final state is enabled.
      setRequestAnimationFrameEnabled(false);
      rafRefreshPending = false;

      // Only a swipe/tap release changes Date.now. A Performance-triggered
      // refresh must leave the Date.now state exactly as it was.
      if (latestConfig && !performanceRefreshPending) {
        latestConfig = Object.assign({}, latestConfig, {
          cbDateNowChecked: false
        });
        window.postMessage({ command: "setSpeedConfig", config: latestConfig }, "*");
      }
      if (performanceRefreshPending) {
        performanceRefreshPending = false;
        try {
          sessionStorage.removeItem(PERFORMANCE_REFRESH_SESSION_KEY);
        } catch (error) {
          // The in-memory state is already cleared.
        }
      }
      refreshCheckActive = false;
      if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
      }
      return;
    }

    // Keep waiting while loading or while detectable refresh activity continues.
    // Canvas-only refreshes that produce no network/DOM signals cannot be
    // reliably distinguished from a swipe that did not refresh the game.
    nativeSetTimeout(checkRefreshCompletion, CHECK_INTERVAL_MS);
  }
})();
