// Short guided tour in a modal dialog. Opens automatically on the first visit
// (remembered in localStorage) and can be restarted from the "Tour" nav button.
// The last step introduces the author with LinkedIn and Portfolio buttons.

import { h, clear, contactLinks } from './components.js';
import { t, getLang } from '../i18n/index.js';
import { loadDemo } from '../actions.js';

export const TOUR_KEY = 'bia-tool-tour-seen';

const STEPS = [
  { id: 'welcome' },
  { id: 'demo' },
  { id: 'processes' },
  { id: 'results' },
  { id: 'export' },
  { id: 'connect', contacts: true }
];

function markSeen() {
  try {
    window.localStorage.setItem(TOUR_KEY, '1');
  } catch (e) {
    /* ignore */
  }
}

export function maybeAutoStartTour() {
  let seen = false;
  try {
    seen = window.localStorage.getItem(TOUR_KEY) === '1';
  } catch (e) {
    seen = true; // no storage: do not nag on every load
  }
  if (!seen) startTour();
}

export function startTour(startAt = 0) {
  if (document.querySelector('dialog.tour[open]')) return;
  const trigger = document.activeElement;
  let i = startAt;
  const titleId = 'tour-title';
  const textId = 'tour-text';
  const dlg = h('dialog', { class: 'dialog tour', 'aria-labelledby': titleId, 'aria-describedby': textId });
  const counter = h('p', { class: 'tour-step muted' });
  const title = h('h2', { id: titleId, class: 'dialog-title', tabindex: '-1' });
  const text = h('p', { id: textId });
  const extra = h('div', { class: 'tour-extra' });
  const dots = h('div', { class: 'tour-dots', 'aria-hidden': 'true' });
  const footer = h('div', { class: 'dialog-actions tour-actions' });
  dlg.append(counter, title, text, extra, dots, footer);

  function close() {
    markSeen();
    dlg.close();
  }

  /** EN | عربي inside the first step: the header toggle is behind the modal tour. */
  function langToggle() {
    return h(
      'div',
      { class: 'tour-lang', role: 'group', 'aria-label': t('lang.label') },
      [['en', 'English'], ['ar', 'العربية']].map(([code, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-small tour-lang-btn',
            lang: code,
            'aria-pressed': String(getLang() === code),
            onclick: () => {
              if (getLang() === code) return;
              window.dispatchEvent(
                new CustomEvent('bia:set-lang', {
                  detail: {
                    code,
                    done: () => {
                      render();
                      dlg.querySelector(`.tour-lang-btn[lang="${code}"]`)?.focus();
                    }
                  }
                })
              );
            }
          },
          label
        )
      )
    );
  }

  function render() {
    const step = STEPS[i];
    counter.textContent = t('tour.step', { n: i + 1, total: STEPS.length });
    title.textContent = t(`tour.${step.id}Title`);
    text.textContent = t(`tour.${step.id}Text`);
    clear(extra);
    if (step.action === 'demo') {
      extra.append(
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            onclick: () => {
              close();
              loadDemo();
            }
          },
          t('act.loadDemo')
        )
      );
    }
    if (i === 0) extra.append(langToggle());
    if (step.contacts) extra.append(contactLinks(['linkedin', 'portfolio'], { cls: 'tour-contacts' }));
    clear(dots);
    STEPS.forEach((_, j) => dots.append(h('span', { class: `tour-dot${j === i ? ' active' : ''}` })));
    clear(footer);
    const last = i === STEPS.length - 1;
    if (!last) footer.append(h('button', { type: 'button', class: 'btn tour-skip', onclick: close }, t('tour.skip')));
    if (i > 0) {
      footer.append(
        h('button', { type: 'button', class: 'btn', onclick: () => { i -= 1; render(); title.focus(); } }, t('tour.back'))
      );
    }
    footer.append(
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-primary tour-next',
          onclick: () => {
            if (last) close();
            else {
              i += 1;
              render();
              title.focus();
            }
          }
        },
        last ? t('tour.finish') : t('tour.next')
      )
    );
  }

  dlg.addEventListener('cancel', () => markSeen());
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) trigger.focus();
  });
  render();
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('.tour-next').focus();
}
