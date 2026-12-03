// Frontend for the Task Manager API. Plain JavaScript, no build step:
// Spring Boot serves this file from src/main/resources/static.

const API = '/api/tasks';

const state = {
  tasks: [],
  filter: readFilter(),
};

const el = {
  form: document.getElementById('addForm'),
  input: document.getElementById('newTitle'),
  addBtn: document.getElementById('addBtn'),
  list: document.getElementById('list'),
  empty: document.getElementById('empty'),
  emptyTitle: document.getElementById('emptyTitle'),
  emptyText: document.getElementById('emptyText'),
  summary: document.getElementById('summary'),
  progressBar: document.getElementById('progressBar'),
  progressText: document.getElementById('progressText'),
  countAll: document.getElementById('countAll'),
  countActive: document.getElementById('countActive'),
  countDone: document.getElementById('countDone'),
  filters: document.querySelectorAll('.filters button'),
  instanceInfo: document.getElementById('instanceInfo'),
  statusDot: document.getElementById('statusDot'),
  userBar: document.getElementById('userBar'),
  userName: document.getElementById('userName'),
  toast: document.getElementById('toast'),
};

// ---------- API calls ----------

async function request(url, options = {}) {
  const res = await fetch(url, {
    // X-Requested-With makes Easy Auth answer 401 instead of redirecting an API call to the login page.
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    ...options,
  });
  if (res.status === 401 || res.status === 403) {
    // The sign-in session expired: reload the page so App Service sends the user to sign in again.
    // Easy Auth answers 403 (not 401) to API calls that send X-Requested-With, so both count.
    window.location.reload();
    throw new Error('Signed out');
  }
  if (!res.ok) {
    throw new Error(`${options.method || 'GET'} ${url} failed with ${res.status}`);
  }
  return res.status === 204 ? null : res.json();
}

async function loadTasks() {
  try {
    state.tasks = await request(API);
    render();
  } catch (err) {
    showToast('Could not load tasks. Is the API running?');
    el.summary.textContent = 'API not reachable';
  }
}

async function addTask(title) {
  const task = await request(API, { method: 'POST', body: JSON.stringify({ title }) });
  state.tasks.push(task);
  render();
}

async function updateTask(task, changes) {
  const body = { title: task.title, done: task.done, ...changes };
  const updated = await request(`${API}/${task.id}`, { method: 'PUT', body: JSON.stringify(body) });
  state.tasks = state.tasks.map(t => (t.id === updated.id ? updated : t));
  render();
}

async function deleteTask(task) {
  await request(`${API}/${task.id}`, { method: 'DELETE' });
  state.tasks = state.tasks.filter(t => t.id !== task.id);
  render();
}

async function loadInfo() {
  try {
    const info = await request('/api/info');
    const where = info.instance === 'local' ? 'your machine' : 'App Service instance';
    const id = info.instance === 'local' ? '' : ` <code>${escapeHtml(info.instance.slice(0, 8))}</code>`;
    const release = info.release ? `<strong>Release ${escapeHtml(info.release)}</strong> · ` : '';
    el.instanceInfo.innerHTML = `${release}Served by ${where}${id} · Java ${escapeHtml(info.javaVersion)} · ${escapeHtml(info.database)}`;
    el.statusDot.className = 'dot ok';
    if (info.user) {
      el.userName.textContent = info.user;
      el.userBar.hidden = false;
    }
  } catch {
    el.instanceInfo.textContent = 'API not reachable';
    el.statusDot.className = 'dot err';
  }
}

// ---------- Rendering ----------

function render() {
  const all = [...state.tasks].sort((a, b) => a.id - b.id);
  const doneCount = all.filter(t => t.done).length;
  const activeCount = all.length - doneCount;

  el.countAll.textContent = all.length;
  el.countActive.textContent = activeCount;
  el.countDone.textContent = doneCount;

  el.summary.textContent = all.length === 0
    ? 'Nothing on your list'
    : `${activeCount} left · ${doneCount} done`;

  const pct = all.length ? Math.round((doneCount / all.length) * 100) : 0;
  el.progressText.textContent = `${pct}%`;
  el.progressBar.style.strokeDashoffset = String(97.4 * (1 - pct / 100));

  el.filters.forEach(b => b.classList.toggle('active', b.dataset.filter === state.filter));

  const visible = all.filter(t =>
    state.filter === 'all' ? true : state.filter === 'done' ? t.done : !t.done);

  el.list.replaceChildren(...visible.map(renderItem));

  el.empty.hidden = visible.length > 0;
  if (visible.length === 0) {
    if (all.length === 0) {
      el.emptyTitle.textContent = 'No tasks yet';
      el.emptyText.textContent = 'Add your first task above. Double-click a task to rename it.';
    } else if (state.filter === 'done') {
      el.emptyTitle.textContent = 'Nothing finished yet';
      el.emptyText.textContent = 'Tick a task to mark it as done.';
    } else {
      el.emptyTitle.textContent = 'All done';
      el.emptyText.textContent = 'Every task on your list is finished.';
    }
  }
}

function renderItem(task) {
  const li = document.createElement('li');
  li.className = 'item' + (task.done ? ' done' : '');

  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'check';
  check.setAttribute('aria-label', task.done ? 'Mark as not done' : 'Mark as done');
  check.innerHTML = '<svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.2 2.2L9.5 3.8"/></svg>';
  check.addEventListener('click', () => run(() => updateTask(task, { done: !task.done })));

  const title = document.createElement('span');
  title.className = 'title';
  title.dir = 'auto';
  title.textContent = task.title;
  title.title = 'Double-click to rename';
  title.addEventListener('dblclick', () => startEdit(li, title, task));

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'delete';
  del.setAttribute('aria-label', `Delete "${task.title}"`);
  del.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  del.addEventListener('click', () => run(() => deleteTask(task)));

  li.append(check, title, del);
  return li;
}

function startEdit(li, titleEl, task) {
  const input = document.createElement('input');
  input.className = 'edit';
  input.dir = 'auto';
  input.maxLength = 200;
  input.value = task.title;
  titleEl.replaceWith(input);
  input.focus();
  input.select();

  let finished = false;
  const finish = save => {
    if (finished) return;
    finished = true;
    const value = input.value.trim();
    if (save && value && value !== task.title) {
      run(() => updateTask(task, { title: value }));
    } else {
      render();
    }
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
}

// ---------- Helpers ----------

async function run(action) {
  try {
    await action();
  } catch (err) {
    console.error(err);
    showToast('Something went wrong. Check that the API is running and try again.');
    loadTasks();
  }
}

let toastTimer;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.hidden = true; }, 3500);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}

function readFilter() {
  try { return localStorage.getItem('taskFilter') || 'all'; } catch { return 'all'; }
}

function saveFilter(value) {
  try { localStorage.setItem('taskFilter', value); } catch { /* storage unavailable */ }
}

// ---------- Events ----------

el.form.addEventListener('submit', async e => {
  e.preventDefault();
  const title = el.input.value.trim();
  if (!title) return;
  el.addBtn.disabled = true;
  await run(async () => {
    await addTask(title);
    el.input.value = '';
  });
  el.addBtn.disabled = false;
  el.input.focus();
});

el.filters.forEach(btn => btn.addEventListener('click', () => {
  state.filter = btn.dataset.filter;
  saveFilter(state.filter);
  render();
}));

loadTasks();
loadInfo();
