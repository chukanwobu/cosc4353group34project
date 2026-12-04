# Final Project Report: QueueSmart – Complete System, Smart Features, and Team Demo

**Project Name:** QueueSmart – Smart Queue Management Application  
**Course:** COSC 4353 – Software Design (Fall 2026)  
**Team:** Group 34  
**Team Members:** Samuel Sabu, Chuka Nwobu, Jordan, Luis  

---

## Executive Summary & System Alignment (A1–A4)

QueueSmart is a complete, end-to-end campus queue management platform that integrates all software engineering deliverables across the semester:

| Milestone | Scope | Realized Implementation in Final System |
| :--- | :--- | :--- |
| **A1 — Design & Architecture** | Domain modeling, User/Admin roles, wait-time & queue workflows | Modular 3-tier architecture separating React UI (`/src`), Express REST services/controllers (`/server/src`), and normalized SQLite RDBMS persistence (`/server/src/db`). |
| **A2 — UI / UX & Front-End** | Auth, User Dashboard, Join Queue, Status Tracker, History, Admin Oversight | React 19 + TypeScript + Vite SPA enhanced with live **Smart Queue Advisor** (`JoinQueue.tsx`, `UserDashboard.tsx`) and Admin **Reports & Exports** (`/admin/reports`, `Reports.tsx`). |
| **A3 — Back-End REST APIs** | Input validations, REST endpoints, unit test suite | Express 4 TypeScript routers (`/api/auth`, `/api/services`, `/api/queue`, `/api/history`, `/api/notifications`) plus new `/api/reports`, `/api/smart`, and `requireAdmin` RBAC middleware. |
| **A4 — Data Design & Persistence** | Real DB replacing in-memory mocks, password encryption | SQLite RDBMS (`PRAGMA foreign_keys = ON`, WAL mode) with 6 tables (`UserCredentials`, `UserProfile`, `Service`, `Queue`, `QueueEntry`, `NotificationHistory`), `bcryptjs` hashing, `CHECK`/`UNIQUE` constraints, and atomic transactions. |
| **Final Project** | Reporting module, Smart/AI feature, End-to-End integration & Demo | Full React-to-SQLite hydration (`QueueContext.tsx`), PDFKit & CSV reporting exports, priority + historical wait prediction & alternative service recommender, and 138 passing automated tests (`89.16%` backend coverage). |

---

## 1. GitHub Repository Link (5 points)

**Repository URL:** [https://github.com/chukanwobu/cosc4353group34project](https://github.com/chukanwobu/cosc4353group34project)

### Repository Contents & Setup Verification
- **Front-End Client (`/src`):** Full React + TypeScript integration fetching and persisting live state via REST APIs and `localStorage` session persistence.
- **Back-End & SQLite Database (`/server/src`):** Express routers, SQLite schema/seed initialization (`database.ts`), repositories (`serviceRepository.ts`, `queueRepository.ts`, `notificationRepository.ts`), RBAC middleware (`adminAuth.ts`), reporting engine (`reportService.ts`), and smart wait predictor (`smartService.ts`).
- **Automated Tests (`/server/tests`):** 7 Vitest + Supertest test suites (`138 / 138` tests passing, **`89.16%`** backend statement coverage).
- **Unified Startup (`README.md` & `scripts/dev-all.mjs`):**
  ```bash
  # Install root & backend dependencies
  npm install && (cd server && npm install)

  # Launch Backend (:5001) + Frontend (:5173) from one terminal
  npm run dev:all

  # Re-run backend unit tests & coverage
  cd server && npm run test:coverage
  ```

---

## 2. Smart / AI-Assisted Feature Documentation

### Feature: Smart Wait-Time Predictor, Alternative Service Recommender & Lead-Time Notification Advisor

1. **What Makes This Feature "Smart":**
   - **Priority-Aware & Historical Wait Estimation (`smartService.ts`):** Instead of using a naive `(position - 1) × duration` rule, `getSmartInsights(serviceId, priority)` counts `in_progress` entries plus only those `waiting` entries whose priority rank (`high = 3`, `medium = 2`, `low = 1`) is greater than or equal to the student's requested urgency (`aheadCount`), giving `priorityWait = aheadCount × duration`. When `aheadCount > 0` and historical finished records exist in `QueueEntry`, it blends live queue load with historical service wait data:
     $$\text{SmartWait} = \text{round}(0.75 \times \text{PriorityWait} + 0.25 \times \text{HistoricalAvgWait})$$
     *(If `aheadCount === 0`, e.g., a `high`-priority request jumping ahead of all `low`-priority entries, `SmartWait = 0`.)*
   - **Congestion Scoring & Faster Alternative Recommender:** Classifies congestion automatically (`high` if closed, `SmartWait ≥ 30 min`, or `activeQueueLength ≥ 3`; `moderate` if `SmartWait ≥ 15 min` or `≥ 1` active; otherwise `low`). For busy or closed services, it scans all open campus services, computes each alternative's wait (`active_len × duration`), and recommends alternatives saving **≥ 5 minutes**.
   - **Off-Peak Window Discovery & Lead-Time Notifications:** Aggregates historical `QueueEntry` timestamps across core campus hours (`9 AM – 5 PM`) to recommend the lowest-traffic `bestTimeWindow`, and computes service-adaptive `notificationLeadMinutes = min(15, max(5, duration))`. Inside `POST /api/queue/serve-next`, when advancing the line brings the next waiting student within `≤ 15` minutes, the backend automatically persists an `"Almost ready!"` alert to `NotificationHistory`.

   **Concrete Example:** If `Financial Aid & Scholarships` (`20 min/user`) has 3 high-priority students waiting (`60 min` wait), `getSmartInsights` flags **`HIGH CONGESTION`**, recommends switching to `Registrar & Records` (`0 min` wait, **saves 60 min**), and surfaces the lowest-traffic historical hour (e.g., `10:00 AM – 11:00 AM`).

2. **How It Improves User Experience (UX):**
   - Students see congestion and realistic priority-adjusted wait times *before* joining, can switch to a faster open service with a single click inside `JoinQueue.tsx`, and receive timely `"Almost ready!"` alerts when they are next in line.

3. **How It Integrates with Existing System Modules:**
   - **SQLite Layer:** Queries live and historical `QueueEntry` and `Service` rows without duplicating state.
   - **REST API (`smartRoutes.ts`):** Exposes `GET /api/smart/overview` (campus fastest/busiest summary) and `GET /api/smart/insights?serviceId=&priority=`.
   - **React UI:** Powers the **Smart Queue Insights** card on [`UserDashboard.tsx`](src/pages/user/UserDashboard.tsx) and the interactive **Smart Queue Advisor** panel inside [`JoinQueue.tsx`](src/pages/user/JoinQueue.tsx).

---

## 3. Report Generation Example & Explanation (3 points)

### How Reports Are Generated
- Administrators navigate to **Reports (`/admin/reports`)** in [`Reports.tsx`](src/pages/admin/Reports.tsx), optionally selecting filters (`Service`, `Ticket Status`, `Start Date`, `End Date`).
- The UI fetches live aggregated analytics from `GET /api/reports/summary`.
- Clicking **Export CSV** or **Export PDF** calls `GET /api/reports/export?format=csv|pdf` ([`reportRoutes.ts`](server/src/routes/reportRoutes.ts)):
  - **CSV Export (`formatReportAsCsv`):** Produces an RFC-4180 escaped `.csv` attachment (`queuesmart-report.csv`).
  - **PDF Export (`formatReportAsPdfBuffer`):** Uses **PDFKit** (`pdfkit`) to stream a formatted multi-section PDF attachment (`queuesmart-report.pdf`).

### Who Can Access Reports
- **Administrators Only (`role === 'admin'`):** Enforced server-side by [`requireAdmin`](server/src/middleware/adminAuth.ts), which validates `x-user-id` directly against `UserCredentials.role` in SQLite. Missing/unknown credentials receive `401 Unauthorized`; student accounts (`role = 'user'`) receive `403 Forbidden`.

### What Data the Report Includes
1. **Queue Usage Statistics (KPIs):** Total tickets (`9`), served (`6`), waiting (`1`), in-progress (`1`), cancelled (`1`), average estimated wait (`142 / 9 = 15.8 min`), completion rate (`Served / (Served + Cancelled) = 6 / (6 + 1) = 86%`), and priority mix (`High: 4 / Medium: 3 / Low: 2`).
2. **Service Details & Queue Activity:** Open/closed status, duration, priority, ticket counts, and per-service average wait times.
3. **User Queue Participation History:** Full participation log (`Ticket ID`, `User Name`, `Email`, `Student ID`, `Service`, `Priority`, `Status`, `Est. Wait`, `Join Time`, `Notes`).

### Generated CSV Example ([`docs/sample-queuesmart-report.csv`](docs/sample-queuesmart-report.csv))

```csv
QueueSmart Queue & Participation Report
Generated At,2026-12-01T17:43:06.344Z
Summary KPIs,Total Tickets: 9,Served: 6,Waiting: 1,In Progress: 1,Cancelled: 1,Avg Wait (min): 15.8,Completion Rate (%): 86

SERVICE ACTIVITY SUMMARY
Service ID,Service Name,Status,Duration (min),Priority,Total Tickets,Served,Active,Cancelled,Avg Wait (min)
1,Academic Advising,Open,15,HIGH,4,2,2,0,15
2,Financial Aid & Scholarships,Open,20,MEDIUM,2,1,0,1,30
3,Registrar & Records,Open,10,MEDIUM,2,2,0,0,5
4,Campus IT Help Desk,Closed,12,LOW,1,1,0,0,12

USER QUEUE PARTICIPATION HISTORY
Ticket ID,User Name,Email,Student ID,Service Name,Priority,Status,Est. Wait (min),Join Time,Notes
TICK-102,Jordan Lee,Guest,1849201,Academic Advising,HIGH,WAITING,15,2026-12-01 17:33:06,Questions about elective prerequisites.
TICK-101,Samuel Sabu,user@queuesmart.com,1984203,Academic Advising,HIGH,IN_PROGRESS,0,2026-12-01 17:18:06,Need degree plan approval for COSC 4353.
TICK-100,Taylor Kim,Guest,1993311,Campus IT Help Desk,LOW,COMPLETED,12,2026-11-30 21:15:00,Campus VPN setup issue.
TICK-097,Maya Patel,Guest,2019384,Academic Advising,HIGH,COMPLETED,30,2026-11-30 19:15:00,Course prerequisite override form.
TICK-098,Samuel Sabu,user@queuesmart.com,1984203,Registrar & Records,MEDIUM,COMPLETED,0,2026-11-30 17:43:06,Official transcript copy pickup.
TICK-099,Alex Rivera,Guest,2041122,Registrar & Records,LOW,COMPLETED,10,2026-11-30 15:15:00,Enrollment letter for internship.
TICK-096,Samuel Sabu,user@queuesmart.com,1984203,Financial Aid & Scholarships,MEDIUM,CANCELLED,40,2026-11-29 20:15:00,Fall tuition installment question.
TICK-095,Luis Estrada,Guest,1904412,Financial Aid & Scholarships,MEDIUM,COMPLETED,20,2026-11-29 17:15:00,Scholarship renewal verification.
TICK-094,Chuka Nwobu,Guest,1892341,Academic Advising,HIGH,COMPLETED,15,2026-11-28 16:15:00,Senior graduation audit check.
```

### Generated PDF Preview ([`docs/sample-queuesmart-report.pdf`](docs/sample-queuesmart-report.pdf))

```text
QueueSmart — Administrative Queue Report
Generated: 12/1/2026, 11:43:06 AM | COSC 4353 Group 34
Applied Filters: Service: All  |  Status: All

1. Queue Usage Statistics
Total Entries: 9  |  Served: 6  |  Waiting: 1  |  In Progress: 1  |  Cancelled: 1
Average Estimated Wait: 15.8 min  |  Completion Rate: 86%  |  Priority Mix (H/M/L): 4/3/2

2. Service Details & Queue Activity
• Academic Advising [OPEN | HIGH | 15m avg] — Total: 4, Served: 2, Active: 2, Cancelled: 0, Avg Wait: 15 min
• Financial Aid & Scholarships [OPEN | MEDIUM | 20m avg] — Total: 2, Served: 1, Active: 0, Cancelled: 1, Avg Wait: 30 min
• Registrar & Records [OPEN | MEDIUM | 10m avg] — Total: 2, Served: 2, Active: 0, Cancelled: 0, Avg Wait: 5 min
• Campus IT Help Desk [CLOSED | LOW | 12m avg] — Total: 1, Served: 1, Active: 0, Cancelled: 0, Avg Wait: 12 min

3. User Queue Participation History
[TICK-102] Jordan Lee (ID: 1849201) — Academic Advising | Priority: HIGH | Status: WAITING | Wait: 15m
[TICK-101] Samuel Sabu (ID: 1984203, user@queuesmart.com) — Academic Advising | Priority: HIGH | Status: IN_PROGRESS | Wait: 0m
... (all 9 participation entries rendered in the downloadable 3.0 KB PDFKit file)
```

---

## 4. Code Coverage Report (2 points)

**Scope Note:** The **`89.16%`** Vitest + V8 coverage report below covers **all backend & database source files (`/server/src`)**. The React/TypeScript frontend (`/src`) is verified separately via `npm run lint` (`0` errors), `tsc -b && vite build` (`0` errors), and end-to-end live integration testing.

```text
 ✓ tests/auth.test.ts (22)
 ✓ tests/queueRepository.test.ts (47)
 ✓ tests/queueRoutes.test.ts (33)
 ✓ tests/services_queue.test.ts (16)
 ✓ tests/reports.test.ts (10)
 ✓ tests/smart.test.ts (5)
 ✓ tests/history_notif.test.ts (5)

 Test Files  7 passed (7)
      Tests  138 passed (138)
```

| Category | Statement Coverage | Branch Coverage | Function Coverage | Line Coverage | Target Benchmark |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **All Backend & DB Files (`server/src`)** | **89.16%** | **78.85%** | **94.20%** | **89.16%** | **≥ 70%–80% (PASSED)** |
| `src/db/` (SQLite & Repositories) | **91.21%** | **83.89%** | **94.87%** | **91.21%** | DB Layer & Repos |
| `src/services/` (Auth, Reports, Smart) | **90.87%** | **80.22%** | **93.33%** | **90.87%** | Business & Smart Logic |
| `src/middleware/adminAuth.ts` | **97.29%** | **83.33%** | **100.00%** | **97.29%** | Admin RBAC Guard |
| `src/routes/` (All REST Routers) | **83.88%** | **73.41%** | **75.00%** | **83.88%** | API Endpoints |
| `src/controllers/authController.ts` | **81.01%** | **64.28%** | **100.00%** | **81.01%** | Auth HTTP Handlers |

---

## 5. Team Contributions (3 points)

| Group Member Name | What is your contribution? | Discussion Notes |
| :--- | :--- | :--- |
| **Samuel Sabu** | Implemented persistent SQLite authentication (`UserCredentials`, `UserProfile`, `bcryptjs` hashing), server-side Admin RBAC guard (`requireAdmin`), the **Smart Wait-Time Predictor & Alternative Service Recommender** (`smartService.ts`, `/api/smart`, Smart Queue Advisor UI), end-to-end `QueueContext.tsx` hydration & `dev:all` launcher, and Final Project integration & report compilation (`auth.test.ts`, `smart.test.ts`, `reports.test.ts`). | Led end-to-end integration of all A1–A4 modules onto `main`, coordinated Admin RBAC enforcement across reporting endpoints, and verified `89.16%` backend test coverage. |
| **Jordan** | Engineered the SQLite persistence layer for `Queue` and `QueueEntry` (`queueRepository.ts`, developed on `jordan-queue-db` and integrated into `main`), priority + FIFO SQL ranking, atomic queue transactions (`joinQueue`, `leaveQueue`, `serveNext`, `reorderTicket`), and `queueRepository.test.ts` + `queueRoutes.test.ts` (`80` tests). | Coordinated sequential ticket IDs (`TICK-xxx`), in-progress counter state transitions, priority-based wait recalculations, and live queue demo flow. |
| **Chuka Nwobu** | Built Admin Overview & Service Management UI (`AdminDashboard.tsx`, `ServiceManagement.tsx`), SQLite CRUD persistence (`serviceRepository.ts`, `serviceRoutes.ts` with 100-char name constraint and open/closed queue sync), and co-designed the Administrator Reporting workflows (CSV/PDF metrics & filtering). | Coordinated open/closed queue status synchronization between `Service` and `Queue` tables and Admin dashboard/reporting demo walkthrough. |
| **Luis** | Built Admin Queue Management UI (`QueueManagement.tsx`), in-app `Notification` component, central SQLite schema & test-isolation updates (`database.ts`), and history/notification endpoints (`/api/history`, `/api/notifications`, `"Almost ready!"` alerts). | Coordinated transactional test resets, realistic multi-service seed records, and user history/notification verification during live demo. |

---

## 6. Project Demo Plan & Run-of-Show (3 points)

### Demo Startup & Credentials
- **Command:** `npm run dev:all` in project root (starts Express + SQLite on `:5001` and Vite on `:5173`).
- **Student Demo Account:** `user@queuesmart.com` / `password123`
- **Admin Demo Account:** `admin@queuesmart.com` / `admin1234`

### Live Demo Steps (All 4 Members Participating)
1. **User Login & Smart Queue Interaction (Samuel Sabu):**
   - Sign in as `user@queuesmart.com` -> show active reservation & **Smart Queue Insights** on `UserDashboard`.
   - Open **Join Queue** -> demonstrate **Smart Queue Advisor** updating congestion & wait time when changing urgency (`Low` vs `High`) and switching to a faster alternative open service -> confirm & join queue.
2. **Database Persistence Check (Samuel Sabu & Jordan):**
   - Hard-refresh (`Cmd+R`) on **Queue Tracker (`/queue-status`)** -> prove ticket, position, and queue counts persist in SQLite.
3. **Queue Management & Priority Reordering (Jordan):**
   - Log out and sign in as `admin@queuesmart.com` -> open **Queue Management (`/admin/queue`)**, reorder waiting tickets (`▲ / ▼`), and click **Serve Next Student**.
4. **Admin Service Management, Notifications & History (Chuka Nwobu & Luis):**
   - Toggle service Open/Closed on **Admin Overview** & create/edit a service on **Services (`/admin/services`)**.
   - Show persisted `"Now serving..."` / `"Almost ready!"` notifications and **History (`/history`)** updates.
5. **Admin Reporting & CSV/PDF Export (Chuka Nwobu & Samuel Sabu):**
   - Open **Reports (`/admin/reports`)** (noting that student accounts receive `403 Forbidden` via `requireAdmin`), apply Service/Status filters, and download live **CSV** (`queuesmart-report.csv`) and **PDF** (`queuesmart-report.pdf`) files.
