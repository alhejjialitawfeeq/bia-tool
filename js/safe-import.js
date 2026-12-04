// Every dynamic import() goes through loadFeature() (tests/versioning.test.js
// checks this). It keeps old and new modules from mixing after a deploy and
// never shows a raw module error to users; see js/boot.js for the background.
//
//   const { printReport } = await loadFeature(() => import('./print.js'));
//
// The import() call stays in the calling module so its relative path resolves
// from that module, through the import map, to the versioned URL.

import { t } from './i18n/index.js';
import { messageDialog } from './ui/components.js';
import { flushSave } from './store.js';

/** Thrown after the friendly message was shown: callers show nothing else. */
export class FeatureLoadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FeatureLoadError';
    this.shown = true;
  }
}

let hasUnsavedWork = () => false;

/** app.js tells us whether the open view has unsaved changes (then we never reload by ourselves). */
export function setUnsavedCheck(fn) {
  hasUnsavedWork = typeof fn === 'function' ? fn : () => false;
}

const boot = () => (typeof window !== 'undefined' && window.BIA_BOOT) || null;

export function isModuleLoadError(err) {
  const b = boot();
  if (b) return b.isModuleLoadError(err);
  return /does not provide an export named|Failed to fetch dynamically imported module|Importing a module script failed/i.test(String((err && err.message) || err));
}

const never = () => new Promise(() => {});

/** Shows the friendly message (in the UI language) and returns the error to throw. */
async function failQuietly(err) {
  console.warn('Feature could not be loaded:', err); // for developers; users get the message below
  await messageDialog(t('err.featureTitle'), t('err.featureLoad'));
  return new FeatureLoadError(String((err && err.message) || err));
}

export async function loadFeature(importer) {
  const b = boot();
  // A tab opened before a deploy would fetch NEW files for its OLD modules: reload first.
  if (b) {
    const v = await b.checkVersion();
    if (v.stale) {
      if (hasUnsavedWork()) {
        b.showBanner(t('err.newVersionSave'), true);
        throw await failQuietly(new Error(`stale page ${v.current} < ${v.server}`));
      }
      flushSave();
      if (b.reloadForNewVersion(v.server)) return never();
    }
  }
  try {
    return await importer();
  } catch (err) {
    if (!isModuleLoadError(err)) throw err;
    if (b && !hasUnsavedWork()) {
      flushSave();
      if (await b.recover('feature')) return never();
    }
    throw await failQuietly(err);
  }
}
