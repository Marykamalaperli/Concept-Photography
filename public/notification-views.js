const categories = [
  ['urgent', 'Urgent assignments', 'triangle-alert'],
  ['shoots', 'Upcoming shoots', 'camera'],
  ['assignments', 'Assignments', 'clipboard-check'],
  ['tasks', 'Task reminders', 'clock-3'],
  ['attendance', 'Attendance', 'map-pin'],
  ['approvals', 'Approvals', 'inbox'],
  ['footage', 'Footage verification', 'archive'],
  ['announcements', 'Company announcements', 'megaphone'],
  ['system', 'System and maintenance', 'settings'],
];

export function createNotificationViews({ actionButton, e, empty, heading, tag, tile, viewLink, today, day, time, shortDate }) {
  let category = 'all';
  let reading = 'all';

  function dateLabel(at) {
    return day(at) === today() ? 'Today' : shortDate.format(at);
  }

  function row(notice, task, routes, symbol, group) {
    const at = notice.start_at ?? notice.created_at;
    const urgent = group === 'urgent';
    const change = task && task.category !== 'Photo shoot' && !task.completed_at && task.work_state !== 'review';
    const action = notice.title === 'Task finishes soon' && change ?
      actionButton('Request time extension', 'task-change', 'clock-3', 'secondary', task.id) :
      task ? actionButton('View task', 'details', 'arrow-right', 'secondary', task.id) :
        notice.title === 'Weekly employee reports ready' && routes.weekly ? viewLink(...routes.weekly) :
        routes[group] ? viewLink(...routes[group]) : '';
    return `<article class="notice-row notification-card" data-unread="${!notice.read_at}">
      ${tile(symbol, urgent ? 'peach' : 'sand')}<div class="notification-content">
        <h3>${e(notice.title)}</h3>
        ${notice.message ? `<p>${e(notice.message)}</p>` : ''}
        <p><time datetime="${new Date(at).toISOString()}">${notice.start_at ? 'Scheduled ' : ''}${dateLabel(at)} · ${time(at)} IST</time></p>
      </div>
      <div class="card-actions">${urgent ? tag('Urgent', 'peach') : task?.priority ? tag('Priority', 'sand') : ''}
        ${notice.read_at ? tag('Read', 'neutral') : tag('Unread', 'sage')}${action}</div></article>`;
  }

  function announcement(item) {
    return `<article class="notice-row notification-card">${tile('megaphone', 'sand')}<div class="notification-content">
      <h3>${e(item.title)}</h3><p>${e(item.message)}</p>
      <p><time datetime="${new Date(item.published_at).toISOString()}">${dateLabel(item.published_at)}</time></p>
    </div><div class="card-actions">${viewLink('announcements', 'Open announcements')}</div></article>`;
  }

  function page({ reminders, operations, announcements, tasks, routes, devices }) {
    const tasksById = new Map(tasks.map((task) => [task.id, task]));
    const upcoming = reminders.map((notice) => ({
      ...notice, category: tasksById.get(notice.task_id)?.category === 'Photo shoot' ? 'shoots' : 'tasks',
    }));
    const notices = [...upcoming, ...operations];
    const unread = notices.filter((notice) => !notice.read_at).length;
    const visible = notices.filter((notice) => reading === 'all' || !notice.read_at);
    const groups = categories.filter(([key]) => category === 'all' || key === category).map(([key, label, symbol]) => {
      const entries = key === 'announcements' ? (reading === 'all' ? announcements.slice(0, 5).map(announcement) : []) :
        visible.filter((notice) => notice.category === key).map((notice) => row(notice, tasksById.get(notice.task_id), routes, symbol, key));
      return entries.length ? `<section class="panel" aria-labelledby="notices-${key}">
        <div class="panel-head"><h2 id="notices-${key}">${label}</h2></div>${entries.join('')}</section>` : '';
    }).filter(Boolean);
    const option = (value, label) => `<option value="${value}"${category === value ? ' selected' : ''}>${label}</option>`;
    return `${heading('Notifications', '', unread ? actionButton('Mark all read', 'read', 'check-check', 'secondary') : '')}
      <div class="notification-layout"><div class="stack">
        <section class="panel notification-filters" aria-label="Notification filters">
          <div><label for="notice-category">Category</label><select id="notice-category">${option('all', 'All categories')}
            ${categories.map(([key, label]) => option(key, label)).join('')}</select></div>
          <div><label for="notice-reading">Reading status</label><select id="notice-reading"><option value="all">All updates</option>
            <option value="unread"${reading === 'unread' ? ' selected' : ''}>Unread only</option></select></div>
        </section>
        ${groups.join('') || `<section class="panel">${empty(reading === 'unread' ?
          'No unread notifications match these filters.' : 'No notifications match these filters.')}</section>`}
      </div>${devices}</div>`;
  }

  const filters = {
    'notice-category': (value) => { category = value; },
    'notice-reading': (value) => { reading = value; },
  };
  return { page, filters, reset() { category = reading = 'all'; } };
}
