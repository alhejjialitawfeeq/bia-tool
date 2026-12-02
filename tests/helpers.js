// Test helpers (not a test file: node --test only runs *.test.js).
import { DEFAULT_BUCKETS, DEFAULT_DESCRIPTORS, CATEGORY_KEYS } from '../js/constants.js';

export function settings(overrides = {}) {
  return {
    threshold: 4,
    buckets: [...DEFAULT_BUCKETS],
    descriptors: JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS)),
    ...overrides
  };
}

/** ratings from 6 digit strings in category order, e.g. r('1234555', ...) */
export function ratingsFrom(rows) {
  const out = {};
  CATEGORY_KEYS.forEach((k, i) => {
    out[k] = rows[i].split('').map(Number);
  });
  return out;
}

/** Same row for every category except the first, which gets `first`. */
export function proc(name, firstRow, otherRow, extra = {}) {
  const rows = [firstRow, otherRow, otherRow, otherRow, otherRow, otherRow];
  return {
    id: extra.id || name,
    name,
    department: 'Dept',
    owner: 'Owner',
    description: '',
    ratings: ratingsFrom(rows),
    rtoOverride: null,
    rpoHours: 0,
    mbco: 'MBCO',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    dependencies: { people: ['X'], itSystems: [], suppliers: [], facilities: [], vitalRecords: [] },
    ...extra
  };
}
