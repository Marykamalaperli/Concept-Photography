import { installGuidance } from './pwa.js';

const steps = [
  ['Profile and password', 'Open My profile from the header. Set your password when asked and add a profile photo if useful.', 'profile', 'Open my profile'],
  ['Attendance and location', 'Choose the office or your assigned shoot and allow location when the clock asks. The workspace records attendance times and GPS verification during check-in and automatic site return. GPS can pause when your phone locks or the browser suspends the workspace.', 'attendance', 'Open attendance'],
  ['Assignments and daily schedules', 'Use My Dashboard for the time clock and today’s priorities. Check My Schedule for shoot locations. Acknowledge work from Tasks and submit your plan from Daily plans.', 'schedule', 'Open my schedule'],
  ['Working hours and breaks', 'Use Start lunch, Personal break or Shoot travel from the time clock. Choose End shift when work is done. Review your clock times and request corrections in Attendance.', 'attendance', 'Open attendance'],
  ['Reminders and installation', 'Choose how this device receives reminders in Notifications. On Android, use the browser’s install option. On iPhone, use Safari’s Share menu and Add to Home Screen.', 'notifications', 'Open notifications'],
  ['Offline work and privacy', 'Updates saved offline stay encrypted for your signed-in account on this device. Return online to sync them. Location verification runs when the workspace can obtain a reading. Review a location gap with the studio admin if needed.', 'work-log', 'Open work log'],
];

export function validGuideProgress(input) {
  const step = Number.isInteger(input?.step) && input.step >= 0 && input.step < steps.length ? input.step : 0;
  const status = ['active', 'skipped', 'complete'].includes(input?.status) ? input.status : 'new';
  return { step, status };
}

export function createHelpViews({ actor, manager, heading, viewLink, actionButton, render }) {
  const memory = new Map();
  const key = () => 'concept-guide-v1:' + actor().id;

  function progress() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key())); } catch { /* Use the tab session. */ }
    return validGuideProgress(saved ?? memory.get(key()));
  }

  function save(value) {
    memory.set(key(), value);
    try { localStorage.setItem(key(), JSON.stringify(value)); } catch { /* Keep the tab session. */ }
  }

  function link(route, label) {
    return route === 'profile' ? actionButton(label, 'profile', 'user-round', 'secondary') : viewLink(route, label);
  }

  function banner() {
    if (manager()) return '';
    const { status } = progress();
    if (status === 'skipped' || status === 'complete') return '';
    return `<aside class="panel guide-banner" aria-label="Employee setup guide"><div><h2>Set up your workspace</h2>
      <p>Review the time clock, assignments and phone settings at your own pace.</p></div>
      <div class="card-actions">${viewLink('help', status === 'active' ? 'Resume setup' : 'Open setup guide')}
      ${actionButton('Skip setup', 'guide-skip', 'x', 'secondary')}</div></aside>`;
  }

  function page() {
    const { step, status } = progress();
    const [title, copy, route, label] = steps[step];
    const guide = manager() ? `<section class="panel guide-step"><h2>Studio administration</h2>
      <p>Review attendance settings, crew assignments and approval permissions from the administrator pages.</p>
      ${viewLink('settings', 'Open settings')} ${viewLink('reviews', 'Open review queue')}</section>` :
      status === 'active' ? `<section class="panel guide-step" aria-labelledby="guide-step-title">
        <p class="guide-counter">Step ${step + 1} of ${steps.length}</p>
        <h2 id="guide-step-title" tabindex="-1">${title}</h2><p>${copy}</p><div>${link(route, label)}</div>
        <div class="card-actions">${step ? actionButton('Back', 'guide-back', 'arrow-left', 'secondary') : ''}
          ${actionButton(step === steps.length - 1 ? 'Finish setup' : 'Continue', 'guide-next', 'arrow-right')}
          ${actionButton('Skip setup', 'guide-skip', 'x', 'secondary')}</div>
      </section>` : `<section class="panel guide-step"><h2 id="guide-step-title" tabindex="-1">Employee setup</h2>
        <p>${status === 'complete' ? 'You completed the guide. You can revisit any topic below.' :
          'The setup guide is optional. Attendance, schedules and tasks remain available while you work through it.'}</p>
        <div class="card-actions">${actionButton(status === 'complete' ? 'Restart setup' : status === 'skipped' ? 'Resume setup' : 'Start setup', 'guide-start', 'arrow-right')}
        ${status === 'new' ? actionButton('Skip setup', 'guide-skip', 'x', 'secondary') : ''}</div>
      </section>`;
    return `${heading('Help & getting started', 'Find the steps for everyday work in the studio workspace.')}
      <div class="stack">${guide}${installGuidance()}<section class="panel guide-resources"><h2>Quick reference</h2>
      <div class="guide-grid">${steps.map(([name, description, href, action]) => `<article><h3>${name}</h3><p>${description}</p>
        ${link(href, action)}</article>`).join('')}</div></section></div>`;
  }

  function action(name) {
    if (manager()) return;
    const { step, status } = progress();
    if (name === 'guide-start') save({ step: status === 'complete' ? 0 : step, status: 'active' });
    if (name === 'guide-back' && status === 'active') save({ step: Math.max(0, step - 1), status });
    if (name === 'guide-next' && status === 'active') {
      save(step === steps.length - 1 ? { step, status: 'complete' } : { step: step + 1, status });
    }
    if (name === 'guide-skip') save({ step, status: 'skipped' });
    render();
    const focus = document.querySelector('#guide-step-title') ?? document.querySelector('main h1');
    if (focus) {
      focus.tabIndex = -1;
      focus.focus({ preventScroll: true });
    }
  }

  return { page, banner, action };
}
