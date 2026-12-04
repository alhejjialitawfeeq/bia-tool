// Report page (step 4): one big "Download report" button; other formats and
// opening a backup file are tucked into collapsed sections.

import { getState } from '../store.js';
import { t, getLang } from '../i18n/index.js';
import { h } from './components.js';
import { stepHeader } from './stepper.js';
import { exportPdf, printArabic, exportCsv, exportJson, importJson, downloadSamplePdf, pdfNote } from '../actions.js';

export function renderReport(container) {
  const ar = getLang() === 'ar';
  const state = getState();
  const btn = (id, label, onClick, cls = 'btn') => h('button', { type: 'button', class: cls, id, onclick: onClick }, label);
  container.append(
    stepHeader(3, t('title.report'), t('step.rep.intro')),
    h(
      'section',
      { class: 'card report-main', 'aria-labelledby': 'page-title' },
      state.processes.length ? null : h('p', { class: 'field-info' }, t('rep.empty')),
      h(
        'div',
        { class: 'export-wrap report-download' },
        h(
          'button',
          { type: 'button', class: 'btn btn-primary btn-big', id: 'export-report', onclick: ar ? printArabic : exportPdf, 'aria-describedby': ar ? 'pdf-note' : null },
          t('rep.download')
        ),
        pdfNote()
      ),
      h(
        'details',
        { class: 'report-more', id: 'report-other' },
        h('summary', {}, t('rep.other')),
        h(
          'div',
          { class: 'button-row' },
          ar ? btn('report-pdf-en', t('act.exportPdfEn'), exportPdf) : btn('report-print-ar', t('act.printAr'), printArabic),
          btn('report-csv', t('act.exportCsv'), exportCsv),
          btn('report-json', t('act.exportJson'), exportJson)
        )
      ),
      h(
        'details',
        { class: 'report-more', id: 'report-open' },
        h('summary', {}, t('rep.open')),
        h('p', { class: 'muted' }, t('rep.openText')),
        btn('report-import', t('act.importJson'), importJson)
      ),
      h('p', { class: 'muted report-sample' }, t('rep.sampleText'), ' ', h('button', { type: 'button', class: 'link-btn', id: 'report-sample-pdf', onclick: downloadSamplePdf }, t('act.samplePdf')))
    )
  );
  return {};
}
