// Mounts the login corner on every screen.
//
// A screen loads this one script instead of repeating the container and the
// four auth script tags: the container is created here, the auth scripts load
// in dependency order, and `window.clemAuthReady` resolves once they have run.
// A screen that reads the auth session awaits that promise rather than the
// script order.
(function (root) {
  const sources = [
    "auth/client.js",
    "auth/session.js",
    "auth/ui/login-modal.js",
    "auth/ui/login-corner.js",
  ];

  function loadNext(index) {
    if (index === sources.length) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = sources[index];
      script.onload = () => loadNext(index + 1).then(resolve, reject);
      script.onerror = () => reject(new Error(`Could not load ${script.src}`));
      document.head.appendChild(script);
    });
  }

  function mount() {
    if (!document.getElementById("login-corner")) {
      const container = document.createElement("div");
      container.id = "login-corner";
      document.body.insertBefore(container, document.body.firstChild);
    }
    return loadNext(0);
  }

  root.clemAuthReady = (document.body
    ? mount()
    : new Promise((resolve) => {
        document.addEventListener("DOMContentLoaded", () => resolve(mount()));
      })
  ).catch((error) => {
    console.error(error);
  });
})(typeof window !== "undefined" ? window : globalThis);
