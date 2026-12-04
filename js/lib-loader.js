// Loads the vendored UMD libraries (/lib) on demand with a classic <script>
// (allowed by the CSP's script-src 'self'), once per file, versioned with the
// stamp in <html data-version> so a deploy never mixes old and new files.

const loaded = new Map();

/** Injects a classic <script> once and resolves when it has loaded. */
export function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(
      src,
      new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.async = false;
        el.onload = () => resolve();
        el.onerror = () => {
          loaded.delete(src);
          el.remove();
          reject(new Error(`Could not load ${src}`));
        };
        document.head.append(el);
      })
    );
  }
  return loaded.get(src);
}

/** lib/<file>?v=<version> */
export function libUrl(file) {
  const v = document.documentElement.dataset.version;
  return `lib/${file}${v ? `?v=${v}` : ''}`;
}
