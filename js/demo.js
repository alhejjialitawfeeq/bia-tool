// Demo dataset: "Najd Horizon Logistics Co." (fictional).
// PURE module: buildDemoData(todayISO) returns a full, valid state object.

import { SCHEMA_VERSION, CURRENCY, DEFAULT_THRESHOLD, DEFAULT_BUCKETS, DEFAULT_DESCRIPTORS } from './constants.js';

export const DEMO_ORG_DESCRIPTION =
  'A mid-size third-party logistics (3PL) provider based in Dammam, Saudi Arabia.';

// Each string is one category across the 7 default buckets (1h, 4h, 24h, 72h, 1w, 2w, 30d).
const DEMO_PROCESSES = [
  {
    name: 'Shipment Dispatch & Fleet Routing',
    department: 'Operations',
    owner: 'Operations Manager',
    description: 'Plans daily loads, assigns vehicles and drivers, and routes the fleet.',
    r: { F: '1234555', O: '2455555', R: '1234455', L: '1122334', C: '2345555', H: '1111111' },
    rpo: 1,
    mbco: 'Dispatch 40% of daily loads using manual route sheets',
    deps: {
      people: ['Dispatchers (6)'],
      itSystems: ['TMS', 'GPS Telematics'],
      suppliers: ['Telecom provider MPLS/4G', 'Fuel card provider', 'Subcontracted hauliers'],
      facilities: ['Second Industrial City Warehouse'],
      vitalRecords: ['Driver licences & vehicle registrations']
    }
  },
  {
    name: 'Customs Clearance',
    department: 'Trade Compliance',
    owner: 'Trade Compliance Manager',
    description: 'Prepares and files customs declarations and releases consignments at port.',
    r: { F: '1134455', O: '1234555', R: '1123445', L: '1245555', C: '1234455', H: '1111111' },
    rpo: 4,
    mbco: 'Clear priority (perishable or medical) consignments only',
    deps: {
      people: ['Licensed customs brokers (3)'],
      itSystems: ['Customs single-window portal'],
      suppliers: ['Telecom provider MPLS/4G'],
      facilities: ['Dammam HQ'],
      vitalRecords: ['Customs declarations & HS codes']
    }
  },
  {
    name: 'Warehouse Inventory Management',
    department: 'Warehousing',
    owner: 'Warehouse Manager',
    description: 'Receives, stores, picks and ships client stock with accurate inventory records.',
    r: { F: '1233455', O: '1345555', R: '1123344', L: '1112233', C: '1234455', H: '1122222' },
    rpo: 1,
    mbco: 'Process 50% of daily inbound and outbound volume with manual stock control',
    deps: {
      people: ['Warehouse supervisors (4)'],
      itSystems: ['WMS'],
      suppliers: ['Telecom provider MPLS/4G'],
      facilities: ['Second Industrial City Warehouse'],
      vitalRecords: ['Inventory master data']
    }
  },
  {
    name: 'Customer Service & Track-and-Trace',
    department: 'Commercial',
    owner: 'Commercial Manager',
    description: 'Answers client enquiries and provides shipment status and proof of delivery.',
    r: { F: '1112334', O: '1123344', R: '1123455', L: '1111222', C: '1234555', H: '1111111' },
    rpo: 24,
    mbco: '',
    deps: {
      people: ['Contact centre agents (10)'],
      itSystems: ['TMS', 'WMS'],
      suppliers: ['Telecom provider MPLS/4G'],
      facilities: ['Dammam HQ'],
      vitalRecords: []
    }
  },
  {
    name: 'Accounts Payable & Supplier Payments',
    department: 'Finance',
    owner: 'Finance Manager',
    description: 'Verifies supplier invoices and pays hauliers, fuel and other suppliers on time.',
    r: { F: '1123455', O: '1112344', R: '1112334', L: '1112334', C: '1111111', H: '1111111' },
    rpo: 24,
    mbco: '',
    deps: {
      people: ['AP accountants (2)'],
      itSystems: ['ERP Finance'],
      suppliers: [],
      facilities: ['Dammam HQ'],
      vitalRecords: ['Supplier bank details']
    }
  },
  {
    name: 'Payroll & WPS Submission',
    department: 'HR',
    owner: 'HR Manager',
    description: 'Runs monthly payroll and submits salary files through the Wage Protection System.',
    r: { F: '1111233', O: '1111233', R: '1112334', L: '1112345', C: '1111111', H: '1111111' },
    rpo: 24,
    mbco: '',
    deps: {
      people: ['Payroll officer (1)'],
      itSystems: ['ERP Finance'],
      suppliers: ['Payroll bank'],
      facilities: ['Dammam HQ'],
      vitalRecords: ['Employee contracts & payroll records']
    }
  }
];

const digits = (s) => s.split('').map(Number);

export function buildDemoData(todayISO) {
  const stamp = `${todayISO}T08:00:00.000Z`;
  return {
    schemaVersion: SCHEMA_VERSION,
    organization: {
      name: 'Najd Horizon Logistics Co.',
      sector: 'Logistics',
      location: 'Dammam, Saudi Arabia',
      assessor: 'Demo Assessor',
      assessmentDate: todayISO,
      scope: 'Eastern Province operations: freight forwarding, warehousing and support functions',
      currency: CURRENCY
    },
    settings: {
      threshold: DEFAULT_THRESHOLD,
      buckets: [...DEFAULT_BUCKETS],
      descriptors: JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS))
    },
    processes: DEMO_PROCESSES.map((p, i) => ({
      id: `00000000-0000-4000-8000-00000000000${i + 1}`,
      name: p.name,
      department: p.department,
      owner: p.owner,
      description: p.description,
      ratings: {
        financial: digits(p.r.F),
        operational: digits(p.r.O),
        reputational: digits(p.r.R),
        legal: digits(p.r.L),
        customer: digits(p.r.C),
        healthSafety: digits(p.r.H)
      },
      rtoOverride: null,
      rpoHours: p.rpo,
      mbco: p.mbco,
      notes: '',
      createdAt: stamp,
      updatedAt: stamp,
      dependencies: {
        people: [...p.deps.people],
        itSystems: [...p.deps.itSystems],
        suppliers: [...p.deps.suppliers],
        facilities: [...p.deps.facilities],
        vitalRecords: [...p.deps.vitalRecords]
      }
    }))
  };
}
