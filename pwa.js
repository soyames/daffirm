// PWA glue that has to run before Flutter boots. Kept in its own file (not an
// inline <script>) so the Content-Security-Policy in index.html stays simple.

// --- Install prompt -------------------------------------------------------
// The browser fires beforeinstallprompt once and only once, usually before
// Flutter has booted. Capture it here and expose it on window so the Dart side
// (lib/services/pwa_interop_web.dart) can query and trigger it later.
(function () {
  let deferredPrompt = null;
  window.__pwaCanInstall = false;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    window.__pwaCanInstall = true;
    // Dart may already be listening; if it is not, it reads the flag above.
    window.dispatchEvent(new Event('pwa-can-install'));
  });

  // Returns 'accepted' | 'dismissed' | 'unavailable'.
  window.__pwaPromptInstall = async function () {
    if (!deferredPrompt) return 'unavailable';
    deferredPrompt.prompt();
    let outcome = 'dismissed';
    try {
      const choice = await deferredPrompt.userChoice;
      outcome = choice && choice.outcome ? choice.outcome : 'dismissed';
    } catch (e) {
      outcome = 'dismissed';
    }
    // The event cannot be reused once prompted.
    deferredPrompt = null;
    window.__pwaCanInstall = false;
    return outcome;
  };

  window.__pwaIsStandalone = function () {
    return window.matchMedia('(display-mode: standalone)').matches ||
           window.matchMedia('(display-mode: window-controls-overlay)').matches ||
           window.navigator.standalone === true;
  };

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    window.__pwaCanInstall = false;
    window.dispatchEvent(new Event('pwa-installed'));
  });
})();

// --- Loading screen -------------------------------------------------------
// index.html shows the logo on the brand background while main.dart.js and
// CanvasKit download (several MB). Fade it out once Flutter paints.
window.addEventListener('flutter-first-frame', () => {
  const splash = document.getElementById('splash');
  if (!splash) return;
  splash.classList.add('done');
  setTimeout(() => splash.remove(), 400);
});

// --- Clean up after older versions ---------------------------------------
// Earlier builds may have left a caching service worker and its caches behind
// in installed PWAs, which can keep serving an old app. The current build has
// no caching worker, so remove any leftover Flutter worker and its caches; the
// next load then comes straight from the deployed site.
(function () {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => {
        const sw = reg.active || reg.waiting || reg.installing;
        if (sw && /flutter_service_worker\.js/.test(sw.scriptURL)) reg.unregister();
      });
    }).catch(() => {});
  }
  if ('caches' in window) {
    caches.keys().then((names) => {
      names.filter((n) => n.indexOf('flutter-') === 0).forEach((n) => caches.delete(n));
    }).catch(() => {});
  }
})();
