// Demo datasets (fictional), stored in English and Arabic:
//   logistics: "Najd Horizon Logistics Co."
//   bank:      "Al-Wadi Retail Bank (fictional)"
// PURE module: buildDemoData(todayISO, { demo, lang }) returns a full, valid
// state object in one language. The ratings and resource attributes are the
// same in both languages; only the text differs.

import { SCHEMA_VERSION, CURRENCY, DEFAULT_THRESHOLD, DEFAULT_BUCKETS, DEFAULT_DESCRIPTORS, DEFAULT_TIER_THRESHOLDS } from './constants.js';
import { addMonths, normalizeTag } from './engine.js';

export const DEMO_IDS = ['logistics', 'bank'];

export const DEMO_ORG_DESCRIPTION =
  'A mid-size third-party logistics (3PL) provider based in Dammam, Saudi Arabia.';

// [English, Arabic]
const L = (en, ar) => ({ en, ar });

// Each ratings string is one category across the 7 default buckets
// (1h, 4h, 24h, 72h, 1w, 2w, 30d); threshold T = 4.
const DEMOS = {
  logistics: {
    idPrefix: '00000000-0000-4000-8000-00000000000',
    // SAR bands sized for a mid-size logistics company
    financial: L(['<25K', '25K–100K', '100K–500K', '500K–2M', '>2M'], ['أقل من 25 ألف', '25 – 100 ألف', '100 – 500 ألف', '500 ألف – 2 مليون', 'أكثر من 2 مليون']),
    // process number -> process numbers it depends on (1-based)
    dependsOn: { 1: [3], 4: [1] },
    validated: [1, 2, 3, 4],
    org: {
      name: L('Najd Horizon Logistics Co.', 'شركة نجد هورايزن للخدمات اللوجستية'),
      sector: 'Logistics',
      location: L('Dammam, Saudi Arabia', 'الدمام، المملكة العربية السعودية'),
      scope: L('Eastern Province operations: freight forwarding, warehousing and support functions', 'عمليات المنطقة الشرقية: الشحن والتخزين والوظائف المساندة'),
      approverRole: L('Chief Operating Officer', 'الرئيس التنفيذي للعمليات')
    },
    processes: [
      {
        name: L('Shipment Dispatch & Fleet Routing', 'إرسال الشحنات وتوجيه الأسطول'),
        department: L('Operations', 'العمليات'),
        owner: L('Operations Manager', 'مدير العمليات'),
        description: L('Plans daily loads, assigns vehicles and drivers, and routes the fleet.', 'تخطيط الحمولات اليومية وتوزيع المركبات والسائقين وتوجيه الأسطول.'),
        r: { F: '1234555', O: '2455555', R: '1234455', L: '1122334', C: '2345555', H: '1111111' },
        rpo: 1,
        mbco: L('Dispatch 40% of daily loads using manual route sheets', 'إرسال 40% من الحمولات اليومية باستخدام كشوف توجيه يدوية'),
        rationale: L(
          'Rated for a weekday morning peak, when most loads leave the yard; customer SLAs start to breach within 4 hours.',
          'قُيّمت في ذروة صباح يوم عمل، حين تغادر معظم الحمولات الساحة؛ وتبدأ مخالفة اتفاقيات مستوى الخدمة مع العملاء خلال 4 ساعات.'
        ),
        deps: {
          people: [L('Dispatchers (6)', 'منسّقو الإرسال (6)')],
          itSystems: [L('TMS', 'نظام إدارة النقل (TMS)'), L('GPS Telematics', 'نظام تتبّع المركبات (GPS)')],
          suppliers: [L('Telecom provider MPLS/4G', 'مزوّد الاتصالات (MPLS/4G)'), L('Fuel card provider', 'مزوّد بطاقات الوقود'), L('Subcontracted hauliers', 'الناقلون من الباطن')],
          facilities: [L('Second Industrial City Warehouse', 'مستودع المدينة الصناعية الثانية')],
          vitalRecords: [L('Driver licences & vehicle registrations', 'رخص السائقين واستمارات المركبات')]
        }
      },
      {
        name: L('Customs Clearance', 'التخليص الجمركي'),
        department: L('Trade Compliance', 'الامتثال التجاري'),
        owner: L('Trade Compliance Manager', 'مدير الامتثال التجاري'),
        description: L('Prepares and files customs declarations and releases consignments at port.', 'إعداد البيانات الجمركية وتقديمها والإفراج عن الشحنات في الميناء.'),
        r: { F: '1134455', O: '1234555', R: '1123445', L: '1245555', C: '1234455', H: '1111111' },
        rpo: 4,
        mbco: L('Clear priority (perishable or medical) consignments only', 'تخليص الشحنات ذات الأولوية فقط (القابلة للتلف أو الطبية)'),
        rationale: L(
          'Rated assuming a vessel arrival day; demurrage and storage charges grow daily and regulatory exposure rises after 24 hours.',
          'قُيّمت بافتراض يوم وصول سفينة؛ تتزايد رسوم التأخير والتخزين يومياً، ويرتفع التعرض التنظيمي بعد 24 ساعة.'
        ),
        deps: {
          people: [L('Licensed customs brokers (3)', 'مخلّصون جمركيون مرخّصون (3)'), L('Customs compliance lead (1)', 'مسؤول الامتثال الجمركي (1)')],
          itSystems: [L('Customs single-window portal', 'منصة النافذة الواحدة الجمركية')],
          suppliers: [L('Telecom provider MPLS/4G', 'مزوّد الاتصالات (MPLS/4G)')],
          facilities: [L('Dammam HQ', 'المقر الرئيسي في الدمام')],
          vitalRecords: [L('Customs declarations & HS codes', 'البيانات الجمركية ورموز النظام المنسّق')]
        }
      },
      {
        name: L('Warehouse Inventory Management', 'إدارة مخزون المستودعات'),
        department: L('Warehousing', 'التخزين'),
        owner: L('Warehouse Manager', 'مدير المستودع'),
        description: L('Receives, stores, picks and ships client stock with accurate inventory records.', 'استلام بضائع العملاء وتخزينها وتجهيزها وشحنها مع سجلات مخزون دقيقة.'),
        r: { F: '1233455', O: '1345555', R: '1123344', L: '1112233', C: '1234455', H: '1122222' },
        rpo: 1,
        rtoOverride: 8,
        rtoReason: L(
          'Manual stock control bridges the first shift; the WMS vendor restore commitment is 8 hours, still well inside the 24h MTPD.',
          'تغطي الرقابة اليدوية على المخزون الوردية الأولى؛ والتزام مورّد نظام إدارة المستودعات بالاستعادة 8 ساعات، وهو ضمن الحد الأقصى المقبول لفترة التعطل (24 ساعة).'
        ),
        mbco: L('Process 50% of daily inbound and outbound volume with manual stock control', 'معالجة 50% من حجم الوارد والصادر اليومي برقابة يدوية على المخزون'),
        rationale: L(
          'Rated for a normal trading week; impacts would be higher during the Ramadan and year-end peaks.',
          'قُيّمت لأسبوع عمل اعتيادي؛ وستكون الآثار أعلى في مواسم رمضان ونهاية العام.'
        ),
        deps: {
          people: [L('Warehouse supervisors (4)', 'مشرفو المستودع (4)')],
          itSystems: [L('WMS', 'نظام إدارة المستودعات (WMS)')],
          suppliers: [L('Telecom provider MPLS/4G', 'مزوّد الاتصالات (MPLS/4G)')],
          facilities: [L('Second Industrial City Warehouse', 'مستودع المدينة الصناعية الثانية')],
          vitalRecords: [L('Inventory master data', 'البيانات الرئيسية للمخزون')]
        }
      },
      {
        name: L('Customer Service & Track-and-Trace', 'خدمة العملاء وتتبّع الشحنات'),
        department: L('Commercial', 'الإدارة التجارية'),
        owner: L('Commercial Manager', 'المدير التجاري'),
        description: L('Answers client enquiries and provides shipment status and proof of delivery.', 'الرد على استفسارات العملاء وتقديم حالة الشحنات وإثبات التسليم.'),
        r: { F: '1112334', O: '1123344', R: '1123444', L: '1111222', C: '1234444', H: '1111111' },
        rpo: 24,
        mbco: L(
          'Answer priority and key-account enquiries by phone, with manual shipment status updates every 4 hours',
          'الرد على استفسارات العملاء الرئيسيين وذوي الأولوية هاتفياً، مع تحديث يدوي لحالة الشحنات كل 4 ساعات'
        ),
        rationale: L(
          'Customers can still be informed by phone and email, so impacts level off at Major rather than Severe.',
          'يمكن إبلاغ العملاء هاتفياً وبالبريد الإلكتروني، لذا يستقر الأثر عند «كبير» لا «جسيم».'
        ),
        deps: {
          people: [L('Contact centre agents (10)', 'موظفو مركز الاتصال (10)')],
          itSystems: [L('TMS', 'نظام إدارة النقل (TMS)'), L('WMS', 'نظام إدارة المستودعات (WMS)')],
          suppliers: [L('Telecom provider MPLS/4G', 'مزوّد الاتصالات (MPLS/4G)')],
          facilities: [L('Dammam HQ', 'المقر الرئيسي في الدمام')],
          vitalRecords: []
        }
      },
      {
        name: L('Accounts Payable & Supplier Payments', 'الحسابات الدائنة ومدفوعات المورّدين'),
        department: L('Finance', 'المالية'),
        owner: L('Finance Manager', 'المدير المالي'),
        description: L('Verifies supplier invoices and pays hauliers, fuel and other suppliers on time.', 'التحقق من فواتير المورّدين وسداد مستحقات الناقلين والوقود وغيرهم في موعدها.'),
        r: { F: '1123455', O: '1112344', R: '1112334', L: '1112334', C: '1111111', H: '1111111' },
        rpo: 24,
        mbco: L(
          'Pay critical suppliers (fuel card provider and subcontracted hauliers) manually through the bank portal',
          'سداد مستحقات المورّدين الحرجين (مزوّد بطاقات الوقود والناقلون من الباطن) يدوياً عبر بوابة البنك'
        ),
        rationale: L(
          'Rated around the weekly supplier payment run; hauliers stop accepting loads after about two weeks of late payment.',
          'قُيّمت حول دورة السداد الأسبوعية للمورّدين؛ يتوقف الناقلون عن قبول الحمولات بعد نحو أسبوعين من تأخر السداد.'
        ),
        deps: {
          people: [L('AP accountants (2)', 'محاسبو الحسابات الدائنة (2)')],
          itSystems: [L('ERP Finance', 'نظام تخطيط الموارد المالي (ERP)')],
          suppliers: [],
          facilities: [L('Dammam HQ', 'المقر الرئيسي في الدمام')],
          vitalRecords: [L('Supplier bank details', 'البيانات المصرفية للمورّدين')]
        }
      },
      {
        name: L('Payroll & WPS Submission', 'الرواتب ورفع ملف حماية الأجور'),
        department: L('HR', 'الموارد البشرية'),
        owner: L('HR Manager', 'مدير الموارد البشرية'),
        description: L(
          'Runs monthly payroll and submits salary files through the Wage Protection System (WPS / Mudad).',
          'تشغيل الرواتب الشهرية ورفع ملفات الأجور عبر نظام حماية الأجور (مُدد).'
        ),
        // Legal and reputational reach Major (4) at 72h -> MTPD 72h, Tier 3
        r: { F: '1111233', O: '1111233', R: '1123445', L: '1124455', C: '1111111', H: '1111111' },
        rpo: 24,
        mbco: L(
          "Submit the WPS salary file on time using the previous month's payroll as a baseline, then correct differences next cycle",
          'رفع ملف الأجور في موعده بالاعتماد على رواتب الشهر السابق، ثم تصحيح الفروقات في الدورة التالية'
        ),
        rationale: L(
          'Rated at worst time: 2 days before the WPS/Mudad salary deadline; late payment triggers regulatory penalties and employee impact.',
          'قُيّمت في أسوأ توقيت: قبل يومين من الموعد النهائي لرفع الأجور عبر نظام حماية الأجور/مُدد؛ ويترتب على تأخر صرف الرواتب غرامات نظامية وأثر على الموظفين.'
        ),
        deps: {
          people: [L('Payroll officer (1)', 'مسؤول الرواتب (1)')],
          itSystems: [L('ERP Finance', 'نظام تخطيط الموارد المالي (ERP)')],
          suppliers: [L('Payroll bank', 'بنك الرواتب')],
          facilities: [L('Dammam HQ', 'المقر الرئيسي في الدمام')],
          vitalRecords: [L('Employee contracts & payroll records', 'عقود الموظفين وسجلات الرواتب')]
        }
      }
    ],
    // Resource attributes, keyed by the English tag. Telecom: no alternative and
    // a capability gap; TMS and the customs compliance lead (one person): no
    // alternative -> single points of failure; the payroll officer is also a
    // one-person role but supports only a Tier 3 process; the warehouse is unknown.
    resources: {
      people: {
        'Customs compliance lead (1)': { alternative: 'no', capabilityHours: null },
        'Payroll officer (1)': { alternative: 'no', capabilityHours: null }
      },
      suppliers: {
        'Telecom provider MPLS/4G': { alternative: 'no', capabilityHours: 4 },
        'Subcontracted hauliers': { alternative: 'yes', capabilityHours: null }
      },
      itSystems: {
        TMS: { alternative: 'no', capabilityHours: 0.5 },
        WMS: { alternative: 'yes', capabilityHours: 2 },
        'ERP Finance': { alternative: 'yes', capabilityHours: 24 }
      },
      facilities: {
        'Dammam HQ': { alternative: 'yes', capabilityHours: 4 }
      }
    }
  },

  bank: {
    idPrefix: '00000000-0000-4000-8000-0000000000b',
    // SAR bands sized for a retail bank
    financial: L(['<1M', '1M–10M', '10M–50M', '50M–250M', '>250M'], ['أقل من مليون', '1 – 10 ملايين', '10 – 50 مليون', '50 – 250 مليون', 'أكثر من 250 مليون']),
    dependsOn: { 3: [1], 5: [1] },
    validated: [1, 3, 4],
    org: {
      name: L('Al-Wadi Retail Bank (fictional)', 'مصرف الوادي للأفراد (خيالي)'),
      sector: 'Banking',
      location: L('Riyadh, Saudi Arabia', 'الرياض، المملكة العربية السعودية'),
      scope: L(
        'Retail banking in the Kingdom: branch and cash services, cards, payments, the contact centre and regulatory reporting',
        'الخدمات المصرفية للأفراد في المملكة: خدمات الفروع والنقد، والبطاقات، والمدفوعات، ومركز الاتصال، والتقارير التنظيمية'
      ),
      approverRole: L('Chief Risk Officer', 'الرئيس التنفيذي للمخاطر')
    },
    processes: [
      {
        name: L('Core banking transactions', 'عمليات النظام المصرفي الأساسي'),
        department: L('Banking Operations', 'العمليات المصرفية'),
        owner: L('Head of Banking Operations', 'رئيس العمليات المصرفية'),
        description: L('Posts deposits, withdrawals, transfers and account maintenance on the core banking system.', 'ترحيل الإيداعات والسحوبات والتحويلات وصيانة الحسابات على النظام المصرفي الأساسي.'),
        r: { F: '2455555', O: '3455555', R: '2345555', L: '2345555', C: '3455555', H: '1111111' },
        rpo: 0,
        mbco: L(
          'Balance enquiries and cash withdrawals up to a daily limit, with postings queued and applied on recovery',
          'استعلام الأرصدة والسحب النقدي حتى حد يومي، مع تجميع القيود وترحيلها عند الاستعادة'
        ),
        rationale: L(
          'Rated at month-end salary day, when transaction volumes peak; customers lose access to funds within hours.',
          'قُيّمت في يوم صرف الرواتب نهاية الشهر حين تبلغ العمليات ذروتها؛ ويفقد العملاء الوصول إلى أموالهم خلال ساعات.'
        ),
        deps: {
          people: [L('Core banking support team (3)', 'فريق دعم النظام المصرفي الأساسي (3)')],
          itSystems: [L('Core banking system', 'النظام المصرفي الأساسي')],
          suppliers: [L('Telecom provider (dual MPLS)', 'مزوّد الاتصالات (MPLS مزدوج)')],
          facilities: [L('Primary data centre', 'مركز البيانات الرئيسي')],
          vitalRecords: [L('Customer account master data', 'البيانات الرئيسية لحسابات العملاء')]
        }
      },
      {
        name: L('Branch cash services', 'الخدمات النقدية في الفروع'),
        department: L('Retail Branches', 'شبكة الفروع'),
        owner: L('Head of Branch Network', 'رئيس شبكة الفروع'),
        description: L('Teller cash deposits and withdrawals, ATM replenishment and branch cash management.', 'الإيداع والسحب النقدي لدى الصرافين، وتغذية أجهزة الصراف الآلي، وإدارة النقد في الفروع.'),
        r: { F: '1123445', O: '1245555', R: '1234455', L: '1123445', C: '1245555', H: '1111222' },
        rpo: 4,
        mbco: L(
          'Keep hub branches and 60% of ATMs supplied with cash; other branches redirect customers',
          'إبقاء الفروع الرئيسية و60% من أجهزة الصراف الآلي مزوّدة بالنقد، مع توجيه عملاء الفروع الأخرى إليها'
        ),
        rationale: L(
          'Rated before a public holiday weekend, when cash demand is highest; empty ATMs draw complaints and media attention within a day.',
          'قُيّمت قبل عطلة رسمية حين يبلغ الطلب على النقد ذروته؛ وتؤدي أجهزة الصراف الفارغة إلى شكاوى واهتمام إعلامي خلال يوم.'
        ),
        deps: {
          people: [L('Branch tellers (120)', 'صرافو الفروع (120)')],
          itSystems: [L('Core banking system', 'النظام المصرفي الأساسي')],
          suppliers: [L('Cash-in-transit supplier', 'مورّد نقل الأموال')],
          facilities: [L('Branch network', 'شبكة الفروع')],
          vitalRecords: []
        }
      },
      {
        name: L('Card payments (mada) authorisation', 'تفويض مدفوعات البطاقات (مدى)'),
        department: L('Cards & Payments', 'البطاقات والمدفوعات'),
        owner: L('Head of Cards', 'رئيس البطاقات'),
        description: L('Authorises mada debit and credit card transactions at merchants, ATMs and online.', 'تفويض عمليات بطاقات مدى والبطاقات الائتمانية لدى التجار وأجهزة الصراف وعبر الإنترنت.'),
        r: { F: '3455555', O: '4555555', R: '3455555', L: '2345555', C: '4555555', H: '1111111' },
        rpo: 0,
        mbco: L(
          'Stand-in authorisation by the scheme for transactions under a set limit',
          'تفويض بديل من الشبكة للعمليات التي تقل عن حد محدد'
        ),
        rationale: L(
          'Rated for a weekend shopping peak; declined card payments affect customers and merchants immediately.',
          'قُيّمت لذروة تسوّق في عطلة نهاية الأسبوع؛ ويتأثر العملاء والتجار فوراً برفض عمليات البطاقات.'
        ),
        deps: {
          people: [L('Payment operations team (5)', 'فريق عمليات المدفوعات (5)')],
          itSystems: [L('Card switch', 'محوّل البطاقات')],
          suppliers: [L('Telecom provider (dual MPLS)', 'مزوّد الاتصالات (MPLS مزدوج)')],
          facilities: [L('Primary data centre', 'مركز البيانات الرئيسي')],
          vitalRecords: [L('Card keys & BIN tables', 'مفاتيح البطاقات وجداول BIN')]
        }
      },
      {
        name: L('SARIE / instant payments', 'سريع / المدفوعات الفورية'),
        department: L('Cards & Payments', 'البطاقات والمدفوعات'),
        owner: L('Head of Payments', 'رئيس المدفوعات'),
        description: L('Sends and receives SARIE and instant (sarie) payments for customers and the bank.', 'إرسال واستقبال المدفوعات عبر نظام سريع والمدفوعات الفورية للعملاء وللمصرف.'),
        r: { F: '2455555', O: '2455555', R: '2345555', L: '2455555', C: '2345555', H: '1111111' },
        rpo: 0,
        mbco: L(
          'Send high-value and government payments before the settlement cut-off; queue the rest',
          'إرسال المدفوعات عالية القيمة والحكومية قبل موعد التسوية، وتأجيل الباقي'
        ),
        rationale: L(
          'Rated on a settlement day; missing the cut-off breaches payment-system obligations and delays customer funds.',
          'قُيّمت في يوم تسوية؛ وتفويت موعد التسوية يخالف التزامات نظام المدفوعات ويؤخر أموال العملاء.'
        ),
        deps: {
          people: [L('Payment operations team (5)', 'فريق عمليات المدفوعات (5)')],
          itSystems: [L('Core banking system', 'النظام المصرفي الأساسي'), L('Payments hub', 'منصة المدفوعات')],
          suppliers: [L('Telecom provider (dual MPLS)', 'مزوّد الاتصالات (MPLS مزدوج)')],
          facilities: [L('Primary data centre', 'مركز البيانات الرئيسي')],
          vitalRecords: []
        }
      },
      {
        name: L('Customer contact centre', 'مركز اتصال العملاء'),
        department: L('Customer Experience', 'تجربة العملاء'),
        owner: L('Head of Customer Experience', 'رئيس تجربة العملاء'),
        description: L('Handles customer calls, card blocking, complaints and fraud reports.', 'استقبال مكالمات العملاء وإيقاف البطاقات والشكاوى وبلاغات الاحتيال.'),
        r: { F: '1112333', O: '1123444', R: '1234455', L: '1112334', C: '1234555', H: '1111111' },
        rpo: 24,
        mbco: L(
          'Card blocking and fraud reporting through the IVR and a reduced team; other enquiries by app and email',
          'إيقاف البطاقات وبلاغات الاحتيال عبر الرد الآلي وفريق مصغّر؛ وباقي الاستفسارات عبر التطبيق والبريد الإلكتروني'
        ),
        rationale: L(
          'The app and IVR absorb most demand for the first days, so impacts become Major only after three days.',
          'يستوعب التطبيق والرد الآلي معظم الطلب في الأيام الأولى، لذا لا يصبح الأثر «كبيراً» إلا بعد ثلاثة أيام.'
        ),
        deps: {
          people: [L('Contact centre agents (40)', 'موظفو مركز الاتصال (40)')],
          itSystems: [L('Core banking system', 'النظام المصرفي الأساسي'), L('Contact centre platform', 'منصة مركز الاتصال')],
          suppliers: [L('Telecom provider (dual MPLS)', 'مزوّد الاتصالات (MPLS مزدوج)')],
          facilities: [L('Riyadh head office', 'المقر الرئيسي في الرياض')],
          vitalRecords: []
        }
      },
      {
        name: L('Regulatory reporting to SAMA', 'التقارير التنظيمية للبنك المركزي السعودي'),
        department: L('Finance & Regulatory Reporting', 'المالية والتقارير التنظيمية'),
        owner: L('Chief Financial Officer', 'الرئيس التنفيذي للمالية'),
        description: L('Prepares and submits periodic prudential and statistical returns to SAMA.', 'إعداد النماذج الاحترازية والإحصائية الدورية ورفعها إلى البنك المركزي السعودي.'),
        r: { F: '1111122', O: '1111233', R: '1112344', L: '1112455', C: '1111111', H: '1111111' },
        rpo: 24,
        mbco: L('Submit the mandatory returns due in the period, with estimates flagged', 'رفع النماذج الإلزامية المستحقة في الفترة، مع الإشارة إلى التقديرات'),
        rationale: L(
          'Rated in the week a quarterly return is due; a late submission becomes a regulatory breach after about a week.',
          'قُيّمت في أسبوع استحقاق نموذج ربع سنوي؛ ويصبح التأخر في الرفع مخالفة تنظيمية بعد نحو أسبوع.'
        ),
        deps: {
          people: [L('Regulatory reporting analyst (1)', 'محلل التقارير التنظيمية (1)')],
          itSystems: [L('Regulatory reporting tool', 'أداة التقارير التنظيمية'), L('Core banking system', 'النظام المصرفي الأساسي')],
          suppliers: [],
          facilities: [L('Riyadh head office', 'المقر الرئيسي في الرياض')],
          vitalRecords: [L('Regulatory return templates', 'نماذج التقارير التنظيمية')]
        }
      }
    ],
    // Core banking system: no alternate core -> single point of failure and a
    // capability gap (4h vs 1h needed). Cash-in-transit: one contract -> SPOF.
    // Data centre: DR site exists, but recovery (2h) is slower than needed -> gap.
    // Payment operations team: alternative unknown and shared -> possible SPOF.
    resources: {
      people: {
        'Regulatory reporting analyst (1)': { alternative: 'no', capabilityHours: null }
      },
      itSystems: {
        'Core banking system': { alternative: 'no', capabilityHours: 4 },
        'Card switch': { alternative: 'yes', capabilityHours: 0.5 }
      },
      suppliers: {
        'Telecom provider (dual MPLS)': { alternative: 'yes', capabilityHours: 0.5 },
        'Cash-in-transit supplier': { alternative: 'no', capabilityHours: null }
      },
      facilities: {
        'Primary data centre': { alternative: 'yes', capabilityHours: 2 }
      }
    }
  }
};

const digits = (s) => s.split('').map(Number);

/** Every English tag of a demo -> its Arabic form (to key resources in Arabic). */
function tagTranslations(demo) {
  const map = new Map();
  for (const p of demo.processes) for (const list of Object.values(p.deps)) for (const t of list) map.set(t.en, t.ar);
  return map;
}

/**
 * A full, valid state object for one demo in one language.
 * @param {string} todayISO  yyyy-mm-dd (assessment, approval and review dates)
 * @param {{demo?: 'logistics'|'bank', lang?: 'en'|'ar'}} opts
 */
export function buildDemoData(todayISO, { demo = 'logistics', lang = 'en' } = {}) {
  const d = DEMOS[demo] || DEMOS.logistics;
  const pick = (v) => (v && typeof v === 'object' && 'en' in v ? (lang === 'ar' ? v.ar : v.en) : v);
  const stamp = `${todayISO}T08:00:00.000Z`;
  const assessor = pick(L('Demo Assessor', 'مُقيِّم تجريبي'));
  const tags = tagTranslations(d);
  const resources = {};
  for (const [type, entries] of Object.entries(d.resources)) {
    resources[type] = {};
    for (const [tag, attrs] of Object.entries(entries)) {
      const shown = lang === 'ar' ? tags.get(tag) || tag : tag;
      resources[type][normalizeTag(shown)] = { ...attrs };
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    organization: {
      name: pick(d.org.name),
      sector: d.org.sector,
      location: pick(d.org.location),
      assessor,
      assessmentDate: todayISO,
      scope: pick(d.org.scope),
      currency: CURRENCY,
      approval: {
        version: '1.0',
        status: 'approved',
        preparedBy: assessor,
        approvedBy: pick(L('Demo Approver', 'مُعتمِد تجريبي')),
        approverRole: pick(d.org.approverRole),
        approvalDate: todayISO,
        nextReviewDate: addMonths(todayISO, 12)
      }
    },
    settings: {
      threshold: DEFAULT_THRESHOLD,
      buckets: [...DEFAULT_BUCKETS],
      tierThresholds: [...DEFAULT_TIER_THRESHOLDS],
      descriptors: { ...JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS)), financial: [...pick(d.financial)] }
    },
    processes: d.processes.map((p, i) => ({
      id: `${d.idPrefix}${i + 1}`,
      name: pick(p.name),
      department: pick(p.department),
      owner: pick(p.owner),
      description: pick(p.description),
      ratings: {
        financial: digits(p.r.F),
        operational: digits(p.r.O),
        reputational: digits(p.r.R),
        legal: digits(p.r.L),
        customer: digits(p.r.C),
        healthSafety: digits(p.r.H)
      },
      rtoOverride: p.rtoOverride === undefined ? null : p.rtoOverride,
      rtoReason: pick(p.rtoReason) || '',
      rpoHours: p.rpo,
      mbco: pick(p.mbco),
      rationale: pick(p.rationale) || '',
      notes: '',
      createdAt: stamp,
      updatedAt: stamp,
      dependencies: Object.fromEntries(Object.entries(p.deps).map(([k, list]) => [k, list.map(pick)])),
      ...(d.dependsOn[i + 1] ? { dependsOn: d.dependsOn[i + 1].map((n) => `${d.idPrefix}${n}`) } : {}),
      ...(d.validated.includes(i + 1) ? { ownerValidation: { validated: true, by: pick(p.owner), date: todayISO } } : {})
    })),
    resources
  };
}

/** JSON with sorted keys, so stored and freshly built states compare equal. */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}

/** Which unedited demo the state is, in which language (or null). */
export function unchangedDemo(state) {
  const date = state && state.organization && state.organization.assessmentDate;
  if (!date) return null;
  const now = canonical(state);
  for (const demo of DEMO_IDS) for (const lang of ['en', 'ar']) if (canonical(buildDemoData(date, { demo, lang })) === now) return { demo, lang };
  return null;
}

/** Organisation names of every demo, in both languages. */
export const DEMO_ORG_NAMES = Object.values(DEMOS).flatMap((d) => [d.org.name.en, d.org.name.ar]);
