# QueueSmart – Smart Queue Management Application

**Course:** COSC 4353 – Software Design (Fall 2026)  
**Team:** Group 34 — Samuel Sabu, Chuka Nwobu, Jordan, Luis  

QueueSmart is a full-stack campus queue management web application allowing students to browse department wait times, receive smart queue recommendations, join virtual lines, and track live status—while enabling administrators to manage services, serve/reorder queues, and generate exportable CSV/PDF reports.

---

## Architecture & Tech Stack

- **Front-End (`/src`):** React 19, TypeScript, React Router DOM, Vite 8
- **Back-End REST API (`/server/src`):** Node.js v20, Express 4, TypeScript
- **Database (`/server/src/db`):** SQLite (`better-sqlite3`) with `PRAGMA foreign_keys = ON`, `bcryptjs` password hashing, and 6 normalized tables (`UserCredentials`, `UserProfile`, `Service`, `Queue`, `QueueEntry`, `NotificationHistory`)
- **Reporting & Exports:** `pdfkit` binary PDF generation + RFC-4180 CSV exporter (`/api/reports`)
- **Smart Feature:** Priority-aware & historical wait-time prediction + alternative service recommender (`/api/smart`)
- **Testing & Quality:** Vitest, Supertest, `@vitest/coverage-v8`, ESLint, `tsc`

---

## Quick Start (Single Command)

1. Install dependencies in both root and `/server`:
   ```bash
   npm install
   cd server && npm install && cd ..
   ```

2. Launch **both** the Backend REST API (`http://localhost:5001`) and Front-End Client (`http://localhost:5173`) together:
   ```bash
   npm run dev:all
   ```

3. Open **`http://localhost:5173`** in your browser.

---

## Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Student (`user`)** | `user@queuesmart.com` | `password123` |
| **Administrator (`admin`)** | `admin@queuesmart.com` | `admin1234` |

---

## Running Tests, Coverage, Lint & Builds

```bash
# Run backend unit & integration tests with coverage report
cd server
npm test
npm run test:coverage

# Build backend TypeScript
npm run build

# In repo root: lint & build frontend
cd ..
npm run lint
npm run build
```

Latest verified backend test suite: **7 test files passed, 144 / 144 tests passed, 88.35% statement coverage**.

---

## Project Structure

```text
├── src/                        # React + TypeScript front-end
│   ├── context/QueueContext.tsx# Live API state & session persistence
│   ├── components/             # Navbar & persistent Notifications
│   ├── pages/auth/             # Login & Register
│   ├── pages/user/             # UserDashboard, JoinQueue (+ Smart Advisor), QueueStatus, History
│   └── pages/admin/            # AdminDashboard, ServiceManagement, QueueManagement, Reports (CSV/PDF)
├── server/                     # Express + TypeScript + SQLite back-end
│   ├── src/db/                 # database.ts, serviceRepository.ts, queueRepository.ts, notificationRepository.ts
│   ├── src/middleware/         # adminAuth.ts (RBAC requireAdmin)
│   ├── src/services/           # authService.ts, reportService.ts, smartService.ts
│   ├── src/routes/             # /api/auth, /api/services, /api/queue, /api/history, /api/notifications, /api/reports, /api/smart
│   └── tests/                  # 7 Vitest + Supertest test suites
├── docs/                       # Sample generated CSV & PDF reports
└── scripts/dev-all.mjs         # Unified full-stack dev launcher
```
