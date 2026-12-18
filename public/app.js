const $ = id => document.getElementById(id);
const CATEGORIES = {
  expense: ['Food', 'Travel', 'Study', 'Shopping', 'Bills', 'Other'],
  income: ['Salary', 'Pocket Money', 'Freelance', 'Other']
};
const COLORS = { Food: '#22d3ee', Travel: '#2f6bff', Study: '#8b5cf6', Shopping: '#f472b6', Bills: '#fbbf24', Other: '#94a3b8' };
const money = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
let expenses = [], editing = null, registering = false, chart = null;
let seen = new Set(); // ids already shown, so only new rows animate

function fillCategories() {
  $('category').replaceChildren(...CATEGORIES[$('type').value].map(c => new Option(c)));
}
$('month').value = today().slice(0, 7);

async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// Build elements with textContent so user input is never run as HTML
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

async function showApp(name) {
  $('auth').hidden = true; $('app').hidden = false;
  $('user').textContent = name;
  expenses = []; seen = new Set();
  $('search').value = ''; $('filter').value = 'all';
  render();
  resetForm();
  await load();
}

function showAuth() {
  if (registering) $('toggle').click(); // always return to the login form
  $('app').hidden = true; $('auth').hidden = false;
}

async function load() { expenses = await api('/api/expenses'); render(); }

function render() {
  const month = $('month').value;
  const inMonth = expenses.filter(e => !month || e.date.startsWith(month));
  const sum = type => inMonth.filter(e => e.type === type).reduce((s, e) => s + Math.round(e.amount * 100), 0) / 100;
  const income = sum('income'), spent = sum('expense');
  $('income').textContent = money(income);
  $('total').textContent = money(spent);
  $('balance').textContent = money(Math.round((income - spent) * 100) / 100);
  renderChart(inMonth.filter(e => e.type === 'expense'));
  renderList();
}

// Draws a darker copy of the ring underneath to give the doughnut depth
const depth = {
  id: 'depth',
  beforeDatasetsDraw(c) {
    const ctx = c.ctx;
    for (const arc of c.getDatasetMeta(0).data) {
      const { x, y, startAngle, endAngle, innerRadius, outerRadius } =
        arc.getProps(['x', 'y', 'startAngle', 'endAngle', 'innerRadius', 'outerRadius'], true);
      for (let i = 10; i > 0; i--) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y + i, outerRadius, startAngle, endAngle);
        ctx.arc(x, y + i, innerRadius, endAngle, startAngle, true);
        ctx.closePath();
        ctx.fillStyle = arc.options.backgroundColor;
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.fill();
        ctx.restore();
      }
    }
  }
};

function renderChart(items) {
  const sums = {};
  items.forEach(e => sums[e.category] = (sums[e.category] || 0) + e.amount);
  const labels = Object.keys(sums);
  const loaded = typeof Chart !== 'undefined';
  $('chartEmpty').textContent = !loaded ? 'Chart could not load. Check your internet connection.'
    : labels.length ? '' : 'No expenses this month yet.';
  $('chart').parentElement.hidden = !loaded || !labels.length;
  if (!loaded || !labels.length) return;

  const data = {
    labels,
    datasets: [{ data: labels.map(l => sums[l]), backgroundColor: labels.map(l => COLORS[l]), borderWidth: 0, hoverOffset: 8 }]
  };
  if (chart) { chart.data = data; chart.update(); return; }
  chart = new Chart($('chart'), {
    type: 'doughnut', data, plugins: [depth],
    options: {
      maintainAspectRatio: false, cutout: '62%', layout: { padding: 12 },
      plugins: {
        legend: { position: 'bottom', labels: { color: '#e8edf8', usePointStyle: true } },
        tooltip: { callbacks: { label: c => ` ${c.label}: ${money(c.parsed)}` } }
      }
    }
  });
}

function renderList() {
  const month = $('month').value, type = $('filter').value;
  const q = $('search').value.trim().toLowerCase();
  const items = expenses.filter(e =>
    (!month || e.date.startsWith(month)) &&
    (type === 'all' || e.type === type) &&
    `${e.title} ${e.category}`.toLowerCase().includes(q));
  let delay = 0;
  $('list').replaceChildren(...items.map(e => {
    const row = el('li', {},
      el('div', { className: 'info', textContent: e.title },
        el('small', {}, el('span', { className: 'badge', textContent: e.category }), e.date)),
      el('span', { className: 'amount ' + e.type, textContent: (e.type === 'income' ? '+' : '−') + money(e.amount) }),
      el('button', { className: 'ghost small', textContent: 'Edit', onclick: () => edit(e) }),
      el('button', { className: 'ghost small', textContent: 'Delete', onclick: () => remove(e) }));
    if (!seen.has(e.id)) {
      seen.add(e.id);
      row.className = 'enter';
      row.style.animationDelay = Math.min(delay++ * 60, 600) + 'ms';
    }
    return row;
  }));
  if (!items.length) $('list').append(el('li', { className: 'empty', textContent: 'No transactions found.' }));
}

function resetForm() {
  editing = null;
  $('expenseForm').reset();
  fillCategories();
  $('formTitle').textContent = 'Add Transaction';
  $('date').value = today();
  $('saveBtn').textContent = 'Add';
  $('cancel').hidden = true;
  $('formError').textContent = '';
}

function edit(e) {
  editing = e.id;
  $('type').value = e.type;
  fillCategories();
  for (const k of ['title', 'amount', 'category', 'date']) $(k).value = e[k];
  $('formTitle').textContent = 'Edit Transaction';
  $('saveBtn').textContent = 'Save';
  $('cancel').hidden = false;
  $('title').focus();
}

async function remove(e) {
  if (!confirm(`Delete "${e.title}"?`)) return;
  try {
    await api('/api/expenses/' + e.id, 'DELETE');
    if (editing === e.id) resetForm();
    await load();
  } catch (err) { $('formError').textContent = err.message; }
}

$('expenseForm').onsubmit = async ev => {
  ev.preventDefault();
  const body = Object.fromEntries(['type', 'title', 'amount', 'category', 'date'].map(k => [k, $(k).value]));
  try {
    await api(editing ? '/api/expenses/' + editing : '/api/expenses', editing ? 'PUT' : 'POST', body);
    $('month').value = body.date.slice(0, 7);
    resetForm();
    await load();
  } catch (err) { $('formError').textContent = err.message; }
};

$('authForm').onsubmit = async ev => {
  ev.preventDefault();
  $('authError').textContent = '';
  try {
    const user = await api(registering ? '/api/register' : '/api/login', 'POST',
      { name: $('name').value, email: $('email').value, password: $('password').value });
    $('authForm').reset();
    await showApp(user.name);
  } catch (err) { $('authError').textContent = err.message; }
};

$('toggle').onclick = () => {
  registering = !registering;
  $('name').hidden = !registering;
  $('name').required = registering;
  $('authBtn').textContent = registering ? 'Create account' : 'Log in';
  $('toggle').textContent = registering ? 'Have an account? Log in' : 'New here? Create an account';
  $('authError').textContent = '';
};

$('month').onchange = render;
$('search').oninput = renderList;
$('filter').onchange = renderList;
$('type').onchange = fillCategories;

// 3D tilt on the summary cards (mouse only)
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.querySelectorAll('.stat').forEach(card => {
    card.onpointermove = ev => {
      if (ev.pointerType !== 'mouse') return;
      const r = card.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width - .5, y = (ev.clientY - r.top) / r.height - .5;
      card.style.transform = `rotateX(${-y * 14}deg) rotateY(${x * 14}deg) translateZ(10px)`;
    };
    card.onpointerleave = () => card.style.transform = '';
  });
}
$('cancel').onclick = resetForm;
$('logout').onclick = async () => { await api('/api/logout', 'POST'); expenses = []; showAuth(); };

api('/api/me').then(u => showApp(u.name)).catch(showAuth);
