// Unfinished input kept between visits: leaving a form never loses it.
// Keys: bia-tool-draft-quick (Quick add), bia-tool-draft-ed-<id> (editor),
// bia-tool-draft-org (Organization). Storage is only touched inside the functions.

export const DRAFT_PREFIX = 'bia-tool-draft-';

export function readDraft(name) {
  try {
    const v = JSON.parse(window.localStorage.getItem(DRAFT_PREFIX + name) || 'null');
    return v && typeof v === 'object' ? v : null;
  } catch (e) {
    return null;
  }
}

export function writeDraft(name, value) {
  try {
    window.localStorage.setItem(DRAFT_PREFIX + name, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

export function clearDraft(name) {
  try {
    window.localStorage.removeItem(DRAFT_PREFIX + name);
  } catch (e) {
    /* ignore */
  }
}

/** Every draft (Quick add, editor, Organization): they belong to the data being replaced. */
export function clearAllDrafts() {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(DRAFT_PREFIX)) keys.push(k);
    }
    for (const k of keys) window.localStorage.removeItem(k);
  } catch (e) {
    /* ignore */
  }
}
