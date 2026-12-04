// "Where to start": the four workflow steps and which ones are done.
// PURE module (no DOM): the Home stepper, the numbered nav and the
// "Next step" bars all read from here.

import { validateOrganization, rankProcesses } from './engine.js';

export const WORKFLOW = [
  { id: 'organization', hash: '#/organization' },
  { id: 'processes', hash: '#/processes' },
  { id: 'results', hash: '#/dashboard' },
  { id: 'export', hash: null } // an action (export the report), not a page
];

/**
 * Steps with done flags, derived from the data:
 * 1 organisation details valid; 2 at least one process; 3 every process
 * complete (so results cover them all); 4 a report was exported since the
 * data was last replaced. `next` is the index of the first step not done
 * (null when all are done).
 */
export function workflowStatus(state, { exported = false } = {}) {
  const orgDone = validateOrganization(state.organization).errors.length === 0;
  const n = state.processes.length;
  const { incomplete } = rankProcesses(state.processes, state.settings);
  const done = [orgDone, n > 0, n > 0 && incomplete.length === 0, Boolean(exported)];
  const next = done.findIndex((d) => !d);
  return { steps: WORKFLOW.map((s, i) => ({ ...s, n: i + 1, done: done[i] })), next: next === -1 ? null : next };
}

/** The step after a page in the workflow (Organization -> Processes -> Results -> Export). */
export function nextStepAfter(pageId) {
  const i = WORKFLOW.findIndex((s) => s.id === pageId);
  return i === -1 || i === WORKFLOW.length - 1 ? null : { ...WORKFLOW[i + 1], n: i + 2 };
}

/** Workflow numbers: Western digits in both languages, like every other number in the app. */
// eslint-disable-next-line no-unused-vars
export function stepNumber(n, lang) {
  return String(n);
}
