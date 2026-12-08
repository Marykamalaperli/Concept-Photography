export const signInStudioLogo = 'sign-in-logo-dark.png';
export const rioSignInLogo = 'rio-ad-agency-stacked-dark.png';
export const rioDrawerLogo = 'rio-ad-agency-horizontal-dark.png';

function accessIcon(name) {
  return `<i class="icon" aria-hidden="true" style="--icon:url('./icons/${name}.svg')"></i>`;
}

export function workspaceAddress(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Enter the complete HTTPS workspace address.');
  }
  return url;
}

export async function workspaceRequest(path, body, stateTag) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (path === 'state' && stateTag) headers['If-None-Match'] = stateTag;
  let response;
  let payload;
  try {
    response = await fetch(`/api/${path}`, {
      headers,
      ...(['login', 'logout', 'session', 'state', 'attendance', 'attendance/offline-key', 'attendance/offline-departure', 'offline/synchronize', 'offline/recover'].includes(path) ? { signal: AbortSignal.timeout(12000) } : {}),
      credentials: 'same-origin',
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
    if (path === 'state' && response.status === 304) return null;
    payload = await response.json();
  } catch {
    throw new Error('The studio workspace could not be reached. Try again.');
  }
  if (!response.ok) {
    const error = new Error(payload?.error || 'The workspace could not complete the request. Try again.');
    error.status = response.status;
    if (Number.isInteger(payload?.attemptId)) error.attemptId = payload.attemptId;
    if (Array.isArray(payload?.conflicts)) error.conflicts = payload.conflicts;
    throw error;
  }
  return path === 'state' ? { data: payload, tag: response.headers.get('ETag') } : payload;
}

export function accessView({ title, description, content, hasRioLogo = false }) {
  return `<div class="auth-layout">
    <section class="auth-aside" aria-label="Concept Photography and Rio Ad Agency">
      <picture class="auth-photo">
        <source type="image/avif" srcset="./sign-in.avif">
        <img src="./sign-in.webp" width="600" height="750" alt="" fetchpriority="high">
      </picture>
      <div class="auth-marks">
        <img class="auth-brand" src="./${signInStudioLogo}" width="108" height="154" alt="" fetchpriority="low">
        ${hasRioLogo ? `<img class="auth-agency-mark" src="./${rioSignInLogo}" width="512" height="289" alt="" fetchpriority="low">`
          : '<span class="auth-agency-name" aria-hidden="true">Rio Ad Agency</span>'}
      </div>
    </section>
    <section class="auth-content" aria-labelledby="access-title">
      <div class="auth-form">
        <h1 id="access-title">${title}</h1>
        <p class="auth-description">${description}</p>
        ${content}
      </div>
    </section>
  </div>`;
}

export function passwordField({ id, label = 'Password', name = 'password', newPassword = false, required = true }) {
  return `<div class="auth-password full">
    <label for="${id}">${label}</label>
    <span class="auth-input with-toggle">${accessIcon('lock-keyhole')}
      <input id="${id}" name="${name}" type="password" autocomplete="${newPassword ? 'new-password' : 'current-password'}"
        maxlength="128" ${newPassword ? 'minlength="12"' : 'placeholder="Enter your password"'}
        autocapitalize="none" spellcheck="false" ${required ? 'required' : ''}>
      <button type="button" class="password-toggle" data-password-toggle aria-controls="${id}"
        aria-label="Show password" title="Show password">${accessIcon('eye')}</button>
    </span>
  </div>`;
}

export function togglePassword(button) {
  const field = document.getElementById(button.getAttribute('aria-controls'));
  if (!(field instanceof HTMLInputElement)) return;
  const visible = field.type === 'password';
  field.type = visible ? 'text' : 'password';
  const label = visible ? 'Hide password' : 'Show password';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = accessIcon(visible ? 'eye-off' : 'eye');
}

export function appearanceField(current = 'system') {
  return `<label class="appearance-control">Appearance
    <select data-appearance aria-label="Appearance">${[['system', 'System default'], ['light', 'Light'], ['dark', 'Dark']]
      .map(([value, label]) => `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`).join('')}</select>
  </label>`;
}

export function loginView(appearance, hasRioLogo = false) {
  return accessView({
    title: 'Sign in',
    description: 'Use your company email and password.',
    hasRioLogo,
    content: `<form class="sign-in-fields" method="dialog" data-form="login">
      <label>Email address
        <span class="auth-input">${accessIcon('mail')}<input name="email" type="email" autocomplete="username" maxlength="254" placeholder="you@company.com" required></span>
      </label>
      ${passwordField({ id: 'sign-in-password' })}
      <p class="form-error" role="alert" hidden></p>
      <button type="submit" class="btn primary auth-submit"><span>Sign in</span>${accessIcon('arrow-right')}</button>
    </form>
    <noscript><p class="auth-help">Enable JavaScript to sign in to the workspace.</p></noscript>
    <div class="auth-connection" data-auth-connection hidden>
      <p role="status"></p>
      <button type="button" class="text-link" data-auth-retry>Retry connection</button>
    </div>
    <p class="auth-help">Need access or a password reset? <strong>Contact your studio admin.</strong></p>
    ${appearanceField(appearance)}`,
  });
}
