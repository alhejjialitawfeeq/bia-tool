// Constants shared by the engine, the UI and the PDF report.
// PURE module: no DOM or browser globals, so it loads in Node for tests.

export const STORAGE_KEY = 'bia-tool-v1';
export const SCHEMA_VERSION = 2;
// Raw copy of saved data that failed to load (never overwritten by autosave).
export const BACKUP_KEY = 'bia-tool-v1-backup';
export const CURRENCY = 'SAR';

export const PORTFOLIO_URL = 'https://ali-alhejji.netlify.app/';

// Author contact links (About page, footer and the last tour step).
export const CONTACTS = {
  portfolio: PORTFOLIO_URL,
  linkedin: 'https://www.linkedin.com/in/ali-al-hejji-45073037a',
  email: 'mailto:alhejjialitawfeeq@gmail.com',
  whatsapp: 'https://wa.me/966567787184',
  telegram: 'https://t.me/+LrCfQXjUvYdlNDk0'
};
export const AUTHOR = 'Ali Alhejji';
export const AUTHOR_ROLE = 'Risk Management student';

export const SECTORS = ['Banking', 'Logistics', 'Healthcare', 'Government', 'Retail', 'Energy', 'Other'];

export const CATEGORIES = [
  { key: 'financial', label: 'Financial' },
  { key: 'operational', label: 'Operational' },
  { key: 'reputational', label: 'Reputational' },
  { key: 'legal', label: 'Legal/Regulatory' },
  { key: 'customer', label: 'Customer' },
  { key: 'healthSafety', label: 'Health & Safety' }
];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

export const SCALE = [
  { value: 1, label: 'Negligible' },
  { value: 2, label: 'Minor' },
  { value: 3, label: 'Moderate' },
  { value: 4, label: 'Major' },
  { value: 5, label: 'Severe' }
];

export const DEFAULT_THRESHOLD = 4;
export const THRESHOLD_OPTIONS = [3, 4, 5];

/** Upper MTPD limits (hours) of T1, T2 and T3; anything longer is T4. Editable in Settings. */
export const DEFAULT_TIER_THRESHOLDS = [4, 24, 168];
export const DEFAULT_BUCKETS = [1, 4, 24, 72, 168, 336, 720];
export const MIN_BUCKETS = 5;
export const MAX_BUCKETS = 8;

export const DEFAULT_DESCRIPTORS = {
  financial: ['<50K', '50K–250K', '250K–1M', '1M–5M', '>5M'],
  operational: [
    'No noticeable effect',
    'Minor delays, workarounds work',
    'Significant backlog',
    'Core service largely unavailable',
    'Total cessation of service'
  ],
  reputational: [
    'No external awareness',
    'Isolated complaints',
    'Local media or social media coverage',
    'National media, partner concern',
    'Sustained national coverage, loss of key partners'
  ],
  legal: [
    'No breach',
    'Minor procedural lapse',
    'Reportable breach',
    'Regulator investigation or fine',
    'Licence suspension or major penalties'
  ],
  customer: [
    'No customers affected',
    '<5% affected',
    '5–20% affected',
    '20–50% affected or key accounts',
    '>50% affected, contract terminations'
  ],
  healthSafety: ['None', 'First aid', 'Medical treatment', 'Serious injury', 'Fatality']
};

export const TIERS = [
  { id: 1, code: 'T1', name: 'Critical', label: 'T1 Critical', maxHours: 4, bg: '#B3261E', fg: '#FFFFFF' },
  { id: 2, code: 'T2', name: 'High', label: 'T2 High', maxHours: 24, bg: '#A64B00', fg: '#FFFFFF' },
  { id: 3, code: 'T3', name: 'Medium', label: 'T3 Medium', maxHours: 168, bg: '#F2C94C', fg: '#1F2937' },
  { id: 4, code: 'T4', name: 'Low', label: 'T4 Low', maxHours: Infinity, bg: '#2E7D32', fg: '#FFFFFF' }
];

// Heat palette, index = rating (0 = unrated).
export const HEAT_COLORS = ['#E5E7EB', '#A5D6A7', '#FFF176', '#FFB74D', '#E53935', '#7F0000'];

// Okabe-Ito colour-blind-friendly palette, one per category, with distinct point styles.
export const CATEGORY_STYLES = {
  financial: { color: '#0072B2', point: 'circle' },
  operational: { color: '#D55E00', point: 'rect' },
  reputational: { color: '#CC79A7', point: 'triangle' },
  legal: { color: '#009E73', point: 'rectRot' },
  customer: { color: '#E69F00', point: 'star' },
  healthSafety: { color: '#56B4E9', point: 'crossRot' }
};

export const DEPENDENCY_TYPES = [
  { key: 'people', label: 'People' },
  { key: 'itSystems', label: 'IT systems' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'facilities', label: 'Facilities' },
  { key: 'vitalRecords', label: 'Vital records' }
];
export const DEPENDENCY_KEYS = DEPENDENCY_TYPES.map((d) => d.key);

export const RTO_OVERRIDE_LABEL = 'Set RTO with a margin below MTPD that is enough for recovery';

export const DISCLAIMER =
  'This tool is an educational and portfolio project. It supports, but does not replace, a professional Business Impact Analysis. Results depend entirely on user-entered ratings and organisation-defined criteria and must be validated by process owners and approved by top management. The methodology is informed by, but not certified against, ISO 22301, ISO/TS 22317 and the BCI Good Practice Guidelines; no standard text is reproduced. The demo organisation and its data are fictional. All data stays in your browser and is never sent to a server.';

export const CITATIONS = [
  'ISO 22301:2019 Security and resilience — Business continuity management systems — Requirements',
  'ISO/TS 22317:2021 Security and resilience — Business continuity management systems — Guidelines for business impact analysis',
  'BCI Good Practice Guidelines 2018'
];
