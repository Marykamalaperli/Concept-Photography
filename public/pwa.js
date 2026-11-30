let standalone;
let installEvent;

function installed() {
  return Boolean(standalone?.matches || navigator.standalone === true);
}

export function showInstallStatus() {
  for (const section of document.querySelectorAll('[data-install-status]')) {
    section.querySelector('[data-install-workspace]').hidden = !installEvent || installed();
    section.querySelector('[data-installed-workspace]').hidden = !installed();
    section.querySelector('[data-install-instructions]').hidden = installed();
  }
}

export function prepareInstallGuidance() {
  standalone = matchMedia('(display-mode: standalone)');
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    showInstallStatus();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = undefined;
    showInstallStatus();
  });
  standalone.addEventListener('change', showInstallStatus);
  document.addEventListener('click', promptInstallation);
}

export function installGuidance() {
  return `<section class="panel guide-step install-guide" data-install-status aria-labelledby="install-title">
    <h2 id="install-title">Install on your phone</h2>
    <p data-installed-workspace hidden>You’re using the installed workspace.</p>
    <div data-install-instructions>
      <p><strong>Android</strong> · Open the Chrome menu and choose Install app or Add to Home screen.</p>
      <p><strong>iPhone</strong> · In Safari, tap Share, then Add to Home Screen. Open the app from its new icon.</p>
      <p>Keep the workspace open for GPS attendance. Phone settings can pause location when the app is in the background.</p>
    </div>
    <button class="btn primary" type="button" data-install-workspace hidden>Install workspace</button>
    <p data-install-result role="status"></p>
  </section>`;
}

async function promptInstallation(event) {
  const button = event.target.closest('[data-install-workspace]');
  if (!button || !installEvent) return;
  const prompt = installEvent;
  const result = button.closest('[data-install-status]').querySelector('[data-install-result]');
  installEvent = undefined;
  button.disabled = true;
  try {
    const { outcome } = await prompt.prompt() ?? await prompt.userChoice;
    result.textContent = outcome === 'accepted' ? 'Installation requested.' : 'You can install later from your browser menu.';
  } catch {
    result.textContent = 'Try the installation steps above.';
  } finally {
    button.disabled = false;
    showInstallStatus();
    result.tabIndex = -1;
    result.focus();
  }
}

export async function watchWorkspaceUpdates({ canReload, warn }) {
  if (!('serviceWorker' in navigator)) return;
  const serviceWorkers = navigator.serviceWorker;
  let registration;
  try {
    registration = await serviceWorkers.register('/push-worker.js');
  } catch {
    return;
  }

  const banner = document.querySelector('#workspace-update');
  function announceUpdate() {
    banner.hidden = !registration.waiting || !serviceWorkers.controller;
  }

  function observeInstallation() {
    registration.installing?.addEventListener('statechange', announceUpdate);
  }
  registration.addEventListener('updatefound', observeInstallation);
  observeInstallation();
  announceUpdate();

  let requested = false;
  let timeout;
  const button = banner.querySelector('button');
  serviceWorkers.addEventListener('controllerchange', () => {
    if (!requested) {
      announceUpdate();
      return;
    }
    clearTimeout(timeout);
    location.reload();
  });
  button.addEventListener('click', () => {
    if (!canReload()) {
      warn('Save or close open work before reloading.');
      return;
    }
    if (!registration.waiting) {
      announceUpdate();
      return;
    }
    requested = true;
    button.disabled = true;
    timeout = setTimeout(() => {
      requested = false;
      button.disabled = false;
      warn('The update is still waiting. Try reloading again.');
    }, 5000);
    registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
  });
}
