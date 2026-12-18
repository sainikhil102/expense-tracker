const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const db = new DatabaseSync(process.env.DB_FILE || path.join(__dirname, 'expenses.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS expenses(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL, amount REAL NOT NULL,
  category TEXT NOT NULL, date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'expense');
`);
// Upgrade older databases: existing rows become expenses
if (!db.prepare('PRAGMA table_info(expenses)').all().some(c => c.name === 'type'))
  db.exec("ALTER TABLE expenses ADD COLUMN type TEXT NOT NULL DEFAULT 'expense'");

const CATEGORIES = {
  expense: ['Food', 'Travel', 'Study', 'Shopping', 'Bills', 'Other'],
  income: ['Salary', 'Pocket Money', 'Freelance', 'Other']
};
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

const text = v => (typeof v === 'string' ? v.trim() : '');

function login(res, user) {
  const token = jwt.sign({ id: user.id, name: user.name }, SECRET, { expiresIn: '7d' });
  res.cookie('token', token, {
    httpOnly: true, sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production', maxAge: 7 * 864e5
  });
  res.json({ name: user.name });
}

function auth(req, res, next) {
  try { req.user = jwt.verify(req.cookies.token, SECRET); next(); }
  catch { res.status(401).json({ error: 'Please log in' }); }
}

function readExpense(body = {}) {
  const title = text(body.title), category = text(body.category), date = text(body.date);
  const amount = Number(body.amount);
  const type = body.type === undefined ? 'expense' : body.type;
  const d = new Date(date + 'T00:00:00Z');
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(d) && d.toISOString().startsWith(date);
  if (!title || title.length > 80 || !(amount > 0 && amount <= 1e9) ||
      !['expense', 'income'].includes(type) || !CATEGORIES[type].includes(category) || !validDate) return null;
  return [title, Math.round(amount * 100) / 100, category, date, type];
}

app.post('/api/register', (req, res) => {
  const name = text(req.body?.name), email = text(req.body?.email).toLowerCase();
  const password = req.body?.password;
  if (!name || !/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 6)
    return res.status(400).json({ error: 'Enter a name, a valid email and a password of 6+ characters' });
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email))
    return res.status(409).json({ error: 'That email is already registered' });
  const r = db.prepare('INSERT INTO users(name,email,password) VALUES(?,?,?)')
    .run(name, email, bcrypt.hashSync(password, 10));
  login(res, { id: Number(r.lastInsertRowid), name });
});

app.post('/api/login', (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(text(req.body?.email).toLowerCase());
  if (!user || !bcrypt.compareSync(String(req.body?.password ?? ''), user.password))
    return res.status(401).json({ error: 'Wrong email or password' });
  login(res, user);
});

app.post('/api/logout', (req, res) => res.clearCookie('token').json({ ok: true }));
app.get('/api/me', auth, (req, res) => res.json({ name: req.user.name }));

app.get('/api/expenses', auth, (req, res) => {
  res.json(db.prepare('SELECT id,title,amount,category,date,type FROM expenses WHERE user_id=? ORDER BY date DESC, id DESC')
    .all(req.user.id));
});

app.post('/api/expenses', auth, (req, res) => {
  const e = readExpense(req.body);
  if (!e) return res.status(400).json({ error: 'Check the title, amount, category and date' });
  const r = db.prepare('INSERT INTO expenses(user_id,title,amount,category,date,type) VALUES(?,?,?,?,?,?)')
    .run(req.user.id, ...e);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

app.put('/api/expenses/:id', auth, (req, res) => {
  const old = db.prepare('SELECT type FROM expenses WHERE id=? AND user_id=?')
    .get(Number(req.params.id) || 0, req.user.id);
  if (!old) return res.status(404).json({ error: 'Not found' });
  const e = readExpense({ type: old.type, ...req.body });
  if (!e) return res.status(400).json({ error: 'Check the title, amount, category and date' });
  const r = db.prepare('UPDATE expenses SET title=?,amount=?,category=?,date=?,type=? WHERE id=? AND user_id=?')
    .run(...e, Number(req.params.id) || 0, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

app.delete('/api/expenses/:id', auth, (req, res) => {
  const r = db.prepare('DELETE FROM expenses WHERE id=? AND user_id=?')
    .run(Number(req.params.id) || 0, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Open http://localhost:${PORT}`));
