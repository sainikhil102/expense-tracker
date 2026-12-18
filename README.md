# Expense Tracker

![Dashboard](screenshots/dashboard.png)

A full stack app to track income and spending, with a dark 3D-style dashboard.

## Features
- Register and log in (hashed passwords, JWT in an HTTP-only cookie)
- Add, edit and delete income and expenses; each user sees only their own
- Monthly balance, income and expense totals
- Category doughnut chart, search and type filter

## Tech stack
HTML, CSS, JavaScript · Node.js, Express · SQLite · Chart.js

## Run locally
Needs Node.js 22.13 or newer.

    npm install
    npm start

Open http://localhost:3000

## Deploying
Set `JWT_SECRET` to a long random string and `NODE_ENV=production` (needs HTTPS).
Without `JWT_SECRET`, users are logged out whenever the server restarts.
SQLite is stored in a file, so the host needs a persistent disk or data is lost on redeploy.

## API
| Method | Route | Purpose |
|---|---|---|
| POST | /api/register, /api/login, /api/logout | Accounts |
| GET | /api/me | Current user |
| GET, POST | /api/expenses | List, add |
| PUT, DELETE | /api/expenses/:id | Edit, delete |