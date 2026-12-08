import { nohemiPath, readNohemi } from './lib/nohemi-font.js';
import { createLocalFiles, fileStoragePath } from './lib/local-files.js';
import { refreshStudioNotices } from './lib/studio-notices.js';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { openWorkspaceDatabase } from './lib/workspace-database.js';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginView, rioDrawerLogo, rioSignInLogo, signInStudioLogo } from './public/access-view.js';
import { sqliteAdapter } from './sqlite-adapter.js';
import { createApi } from './lib/workspace-api.js';
import { refreshReminders } from './lib/reminders.js';
import { createCalendar } from './lib/calendar.js';
import { createMobilePush } from './lib/mobile-push.js';
import { refreshAttendanceGaps } from './lib/attendance-gaps.js';
import { minimizeHistoricalDetails } from './lib/retention.js';

if (process.platform !== 'win32') process.umask(0o077);

const root = dirname(fileURLToPath(import.meta.url));
const installedRioLogos = [rioSignInLogo, rioDrawerLogo,
  'rio-ad-agency-stacked.png', 'rio-ad-agency-horizontal.png',
  'rio-ad-agency-stacked-light.png', 'rio-ad-agency-horizontal-light.png',
].filter((file) => existsSync(resolve(root, 'public', file)));
const nohemi = readNohemi();
const nohemiCSS = nohemi ? readFileSync(resolve(root, 'public/nohemi.css'), 'utf8') : '';
if (!nohemi) console.warn('NOHEMI is unavailable. Install the supplied archive with npm run install:font and restart the workspace.');
const database = process.env.DATABASE_PATH || resolve(root, 'data/workforce.sqlite');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const publicOrigin = process.env.PUBLIC_ORIGIN && new URL(process.env.PUBLIC_ORIGIN);
const loopback = ['localhost', '127.0.0.1', '::1'].includes(host);
const connection = openWorkspaceDatabase(database, process.env.BACKUP_DIRECTORY, {
  allowRehearsal: process.env.CONCEPT_REHEARSAL === '1' && loopback && !publicOrigin && !process.env.TRUST_PROXY_IP,
});
const db = sqliteAdapter(connection);
if (publicOrigin && (publicOrigin.href !== `${publicOrigin.origin}/` ||
    (publicOrigin.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(publicOrigin.hostname)))) {
  throw new Error('Set PUBLIC_ORIGIN to the HTTPS workspace origin with no path, query, or credentials.');
}
const keyPath = process.env.TLS_KEY_PATH;
const certPath = process.env.TLS_CERT_PATH;
const files = database === ':memory:' ? null : createLocalFiles(db, {
  directory: fileStoragePath(database, process.env.FILE_STORAGE_DIRECTORY),
  siteOrigin: publicOrigin?.origin,
  retentionDays: Number(process.env.FILE_RETENTION_DAYS || 30), studioFiles: true,
});
if (Boolean(keyPath) !== Boolean(certPath)) throw new Error('Set both TLS_KEY_PATH and TLS_CERT_PATH for direct HTTPS.');
const secureCookies = Boolean(keyPath || publicOrigin?.protocol === 'https:' || process.env.SECURE_COOKIES === '1');
if (!keyPath && !loopback) {
  throw new Error('Direct LAN access requires HTTPS. Bind a reverse-proxied workspace to loopback.');
}
const trustedProxy = process.env.TRUST_PROXY_IP;
if (trustedProxy && (!isIP(trustedProxy) || !publicOrigin || !secureCookies)) {
  throw new Error('TRUST_PROXY_IP requires a proxy IP address and an HTTPS public origin.');
}

const mobilePush = process.env.ENABLE_WEB_PUSH === '1'
  ? createMobilePush((await import('web-push')).default, process.env.WEB_PUSH_CONTACT || publicOrigin?.origin || 'https://localhost')
  : undefined;
let api;
let calendar;

const assets = new Map([
  ...installedRioLogos.map((file) => ['/' + file, ['public/' + file, 'image/png']]),
  ['/', ['public/index.html', 'text/html']],
  ['/access.css', ['public/access.css', 'text/css']],
  ['/theme.js', ['public/theme.js', 'text/javascript']],
  ['/styles.css', ['public/styles.css', 'text/css']],
  ['/offline-queue.js', ['public/offline-queue.js', 'text/javascript']],
  ['/shoot-submission-views.js', ['public/shoot-submission-views.js', 'text/javascript']],
  ['/account-views.js', ['public/account-views.js', 'text/javascript']],
  ['/staff-roles.js', ['lib/staff-roles.js', 'text/javascript']],
  ['/companies.js', ['public/companies.js', 'text/javascript']],
  ['/audit-views.js', ['public/audit-views.js', 'text/javascript']],
  ['/scoped-views.js', ['public/scoped-views.js', 'text/javascript']],
  ['/review-views.js', ['public/review-views.js', 'text/javascript']],
  ['/projects-views.js', ['public/projects-views.js', 'text/javascript']],
  ['/revenue-views.js', ['public/revenue-views.js', 'text/javascript']],
  ['/footage-views.js', ['public/footage-views.js', 'text/javascript']],
  ['/worksheet-views.js', ['public/worksheet-views.js', 'text/javascript']],
  ['/operations-views.js', ['public/operations-views.js', 'text/javascript']],
  ['/hr-views.js', ['public/hr-views.js', 'text/javascript']],
  ['/help-views.js', ['public/help-views.js', 'text/javascript']],
  ['/work-hours.js', ['lib/work-hours.js', 'text/javascript']],
  ['/hr-policy.js', ['lib/hr-policy.js', 'text/javascript']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/advanced-views.js', ['public/advanced-views.js', 'text/javascript']],
  ['/finance-report.js', ['public/finance-report.js', 'text/javascript']],
  ['/start-workspace.js', ['public/start-workspace.js', 'text/javascript']],
  ['/access-view.js', ['public/access-view.js', 'text/javascript']],
  ['/mobile-alerts.js', ['public/mobile-alerts.js', 'text/javascript']],
  ['/print-report.js', ['public/print-report.js', 'text/javascript']],
  ['/insight-views.js', ['public/insight-views.js', 'text/javascript']],
  ['/notification-views.js', ['public/notification-views.js', 'text/javascript']],
  ['/pwa.js', ['public/pwa.js', 'text/javascript']],
  ['/push-worker.js', ['public/push-worker.js', 'text/javascript']],
  ['/offline.html', ['public/offline.html', 'text/html']],
  ['/manifest.webmanifest', ['public/manifest.webmanifest', 'application/manifest+json']],
  ['/concept-logo.png', ['public/concept-logo.png', 'image/png']],
  ['/brand-mark.png', ['public/brand-mark.png', 'image/png']],
  ['/app-icon-192.png', ['public/app-icon-192.png', 'image/png']],
  ['/app-icon-512.png', ['public/app-icon-512.png', 'image/png']],
  ['/sign-in.webp', ['public/sign-in.webp', 'image/webp']],
  ['/sign-in.avif', ['public/sign-in.avif', 'image/avif']],
  ['/sign-in-logo.png', ['public/sign-in-logo.png', 'image/png']],
  ['/' + signInStudioLogo, ['public/' + signInStudioLogo, 'image/png']],
  ['/attendance-policy.js', ['lib/attendance-policy.js', 'text/javascript']],
  ['/studio.webp', ['public/studio.webp', 'image/webp']],
]);

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

const compress = promisify(gzip);

async function sendState(req, res, payload) {
  const body = JSON.stringify(payload);
  const tag = 'W/"' + createHash('sha256').update(body).digest('base64url') + '"';
  const headers = { 'Cache-Control': 'private, no-store', ETag: tag, Vary: 'Cookie, Accept-Encoding' };
  if (req.headers['if-none-match'] === tag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  const acceptsGzip = req.headers['accept-encoding']?.split(',').some((option) => {
    const [format, quality = 'q=1'] = option.trim().split(';');
    return format.trim().toLowerCase() === 'gzip' && Number(quality.trim().slice(2)) > 0;
  });
  const zipped = body.length > 4096 && acceptsGzip ? await compress(body) : null;
  if (zipped) headers['Content-Encoding'] = 'gzip';
  res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(zipped ?? body);
}

const handle = async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    if (path === '/healthz' && req.method === 'GET') {
      await db.get('SELECT 1');
      sendJson(res, 200, { ok: true });
      return;
    }
    const feed = path.match(/^\/calendar\/([a-f0-9]{64})\.ics$/);
    if (feed && ['GET', 'HEAD'].includes(req.method)) {
      const content = await calendar.read(db, feed[1], { track: req.method === 'GET' });
      res.writeHead(content === null ? 404 : 200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store' });
      res.end(req.method === 'HEAD' ? undefined : content ?? '');
      return;
    }
    if (files && (path === '/api/files' || path.startsWith('/api/files/') || path.startsWith('/api/avatars/'))) {
      await files.serve(req, res, url);
      return;
    }
    if (path.startsWith('/api/')) {
      const forwarded = req.headers['x-forwarded-for']?.split(',').at(-1)?.trim();
      if (trustedProxy && req.socket.remoteAddress?.replace(/^::ffff:/, '') === trustedProxy && isIP(forwarded ?? '')) {
        req.clientAddress = forwarded;
      }
      const payload = await api(req, res, path);
      if (res.writableEnded) return;
      if (path === '/api/state' && req.method === 'GET') {
        await sendState(req, res, payload);
        return;
      }
      sendJson(res, 200, payload);
      return;
    }
    if (nohemi && path === nohemiPath && ['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(200, {
        'Content-Type': 'font/ttf',
        'Content-Length': nohemi.length,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end(req.method === 'HEAD' ? undefined : nohemi);
      return;
    }
    const icon = path.match(/^\/icons\/([a-z0-9-]+)\.svg$/);
    const asset = assets.get(path) || (icon && [`node_modules/lucide-static/icons/${icon[1]}.svg`, 'image/svg+xml']);
    if (!asset || !['GET', 'HEAD'].includes(req.method)) {
      sendJson(res, 404, { error: 'Page not found.' });
      return;
    }
    const source = await readFile(resolve(root, asset[0]));
    const features = [
      /(?:^|;\s*)concept_session=[a-f0-9]{64}(?:;|$)/.test(req.headers.cookie ?? '') && '<meta name="concept-session" content="possible">',
      mobilePush && '<meta name="concept-web-push" content="enabled">',
      installedRioLogos.includes(rioSignInLogo) && '<meta name="rio-sign-in-logo" content="available">',
      installedRioLogos.includes(rioDrawerLogo) && '<meta name="rio-drawer-logo" content="available">',
      nohemi && `<link rel="preload" href="${nohemiPath}" as="font" type="font/ttf" crossorigin>`,
    ].filter(Boolean).join('\n  ');
    const content = path === '/' ? source.toString('utf8')
      .replace('<!-- ACCESS_HEAD -->', `${features}\n  <link rel="stylesheet" href="./access.css">\n  <script type="module" src="./start-workspace.js"></script>`)
      .replace('<!-- SIGN_IN -->', () => loginView(undefined, installedRioLogos.includes(rioSignInLogo))) :
      path === '/access.css' && nohemiCSS ? source.toString('utf8') + '\n' + nohemiCSS : source;
    res.writeHead(200, {
      'Content-Type': asset[1],
      'Cache-Control': path === '/' ? 'private, no-store' :
        /^(image|font)\//.test(asset[1]) ? 'public, max-age=86400' : 'no-cache',
      'Content-Security-Policy': "default-src 'self'; font-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (res.headersSent || res.destroyed) { res.destroy(); return; }
    const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
    if (status === 500) console.error('Request failed.', error.code ?? error.name);
    sendJson(res, status, { error: status === 500 ? 'Something went wrong. Try again.' : error.message,
      ...(status === 409 && error.conflicts ? { conflicts: error.conflicts } : {}),
      ...(status === 409 && error.attemptId ? { attemptId: error.attemptId } : {}) });
  }
};

const requests = new Set();
function serve(req, res) {
  const running = handle(req, res).finally(() => requests.delete(running));
  requests.add(running);
}

const server = keyPath
  ? createSecureServer({ key: readFileSync(keyPath), cert: readFileSync(certPath) }, serve)
  : createServer(serve);
const maintenance = new Set();
function schedule(interval, job, failure) {
  let running;
  return setInterval(() => {
    if (running) return;
    running = job().catch((error) => console.error(failure, error.code ?? error.name)).finally(() => {
      maintenance.delete(running);
      running = undefined;
    });
    maintenance.add(running);
  }, interval).unref();
}

const timers = [
  schedule(15_000, async () => {
    await refreshReminders(db);
    await refreshStudioNotices(db);
    await refreshAttendanceGaps(db);
    await mobilePush?.dispatch(db);
  }, 'Could not refresh work reminders.'),
  schedule(60_000, () => api.prepareWeekly(), 'Could not prepare employee reports.'),
  schedule(60 * 60_000, async () => {
    await files?.prune();
    await minimizeHistoricalDetails(db);
  }, 'Could not apply retention settings.'),
];

let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  for (const timer of timers) clearInterval(timer);
  console.log(`Workspace stopping after ${signal}.`);
  server.close(async (error) => {
    try {
      await Promise.all([...maintenance, ...requests]);
      connection.close();
      if (error) throw error;
      console.log('Workspace stopped. SQLite connection closed.');
    } catch (failure) {
      console.error('Workspace shutdown failed.', failure.code ?? failure.name);
      process.exitCode = 1;
    }
  });
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

server.listen(port, host, () => {
  const displayHost = host.includes(':') ? `[${host}]` : host;
  const localUrl = `${keyPath ? 'https' : 'http'}://${displayHost}:${server.address().port}`;
  calendar = createCalendar({ workspaceUrl: publicOrigin?.origin ?? localUrl });
  api = createApi(db, { secureCookies, mobilePush, calendar, siteOrigin: publicOrigin?.origin, studioOptions: {
    directory: process.env.DOCUMENT_ASSET_DIRECTORY || (database !== ':memory:' ? resolve(dirname(database), 'document-assets') : null),
    font: process.env.DOCUMENT_FONT_FILE || undefined,
  } });
  console.log(`Concept Photography workspace listening on ${localUrl}`);
});
