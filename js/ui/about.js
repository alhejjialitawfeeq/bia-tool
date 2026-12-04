// Methodology / About page, including the "About the Author" section.

import { getState } from '../store.js';
import { CITATIONS, CATEGORIES } from '../constants.js';
import { h, pageHeader, contactLinks } from './components.js';
import { tierParams } from '../engine.js';
import { t, fmtHours, getLang } from '../i18n/index.js';

// Formulas read left to right, unless the text is Arabic (a formula explained in words).
const f = (text) => h('code', { class: 'formula', dir: /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr' }, text);

function term(termKey, defKey) {
  return h('li', {}, h('strong', {}, t(termKey)), ' ', t(defKey));
}

export function renderAbout(container) {
  const s = getState().settings;
  const sep = getLang() === 'ar' ? '، ' : ', ';
  const labels = s.buckets.map(fmtHours).join(sep);
  const last = s.buckets[s.buckets.length - 1];
  container.append(
    pageHeader(t('title.about')),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-what' },
      h('h2', { id: 'a-what' }, t('about.whatTitle')),
      h('p', {}, t('about.whatText')),
      h(
        'ul',
        {},
        term('about.mtpdTerm', 'about.mtpdDef'),
        term('about.rtoTerm', 'about.rtoDef'),
        term('about.rpoTerm', 'about.rpoDef'),
        term('about.mbcoTerm', 'about.mbcoDef')
      )
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-method' },
      h('h2', { id: 'a-method' }, t('about.methodTitle')),
      h('p', {}, t('about.methodIntro', { n: CATEGORIES.length, cats: CATEGORIES.map((c) => t(`cat.${c.key}`)).join(sep), buckets: labels })),
      h(
        'ol',
        {},
        h('li', {}, h('strong', {}, t('about.peak')), ' ', f(t('about.peakFormula'))),
        h('li', {}, h('strong', {}, t('about.mtpd')), ' ', t('about.mtpdRule', { t: s.threshold, beyond: t('mtpd.beyond', { lastHours: last }) })),
        h('li', {}, h('strong', {}, t('about.rto')), ' ', t('about.rtoRule'), ' ', h('em', { id: 'about-rto-granularity' }, t('about.rtoGranularity'))),
        h('li', {}, h('strong', {}, t('about.rpo')), ' ', t('about.rpoRule')),
        h('li', {}, h('strong', {}, t('about.tier')), ' ', t('about.tierRule', tierParams(s))),
        h('li', {}, h('strong', {}, t('about.ranking')), ' ', t('about.rankingRule')),
        h('li', {}, h('strong', {}, t('about.deps')), ' ', t('about.depsRule')),
        h('li', { id: 'about-quick' }, h('strong', {}, t('about.quick')), ' ', t('about.quickRule'))
      )
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-lim' },
      h('h2', { id: 'a-lim' }, t('lim.title')),
      h('ul', {}, ['lim.step', 'lim.rto', 'lim.rpo', 'lim.subjective'].map((k) => h('li', {}, t(k)))),
      h('p', {}, h('strong', {}, t('lim.regionalTitle')), ' ', t('lim.regional'))
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-ref' },
      h('h2', { id: 'a-ref' }, t('about.refTitle')),
      h('p', {}, t('about.refIntro')),
      h('ul', {}, CITATIONS.map((c) => h('li', { lang: 'en', dir: 'ltr' }, c)))
    ),
    h(
      'section',
      { class: 'card author-card', 'aria-labelledby': 'a-author' },
      h('h2', { id: 'a-author' }, t('author.title')),
      h(
        'p',
        { class: 'author-name' },
        h('span', { lang: 'en', dir: 'ltr' }, 'Ali Alhejji'),
        h('span', { class: 'author-sep', 'aria-hidden': 'true' }, ' | '),
        h('span', { lang: 'ar', dir: 'rtl' }, 'علي آل حجي')
      ),
      h('p', { class: 'author-bio' }, t('author.bio')),
      contactLinks(['portfolio', 'linkedin', 'email', 'whatsapp', 'telegram'], { cls: 'author-links' })
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-built' },
      h('h2', { id: 'a-built' }, t('about.builtTitle')),
      h('p', { class: 'ai-disclosure', id: 'ai-disclosure' }, h('strong', {}, t('about.aiDisclosure'))),
      h('ol', {}, ['built1', 'built2', 'built3', 'built4'].map((k) => h('li', {}, t(`about.${k}`)))),
      h('p', {}, t('about.builtExample'))
    ),
    h('section', { class: 'card prose', 'aria-labelledby': 'a-about' }, h('h2', { id: 'a-about' }, t('about.aboutTitle')), h('p', {}, t('about.privacy'))),
    h('section', { class: 'card prose', 'aria-labelledby': 'a-disc' }, h('h2', { id: 'a-disc' }, t('about.disclaimerTitle')), h('p', {}, t('disclaimer')))
  );
  return {};
}
