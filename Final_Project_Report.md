# Final Project Report: QueueSmart – Complete System, Smart Features & Team Demo
**Project Name:** QueueSmart – Smart Queue Management Application  
**Course:** COSC 4353 – Software Design (2026 Fall)  
**Team Name / Number:** Group 34  
**Team Members:** Samuel Sabu, Jordan, Chuka, Luis  

---

## 1. GitHub Repository Link (5 points)

**Repository URL:** [https://github.com/chukanwobu/cosc4353group34project](https://github.com/chukanwobu/cosc4353group34project)

### End-to-End Integration Summary
- **Front-End Client (`/src`):** React + TypeScript + Vite SPA covering Authentication (`Login`, `Register`), User Workflows (`UserDashboard`, `JoinQueue`, `QueueStatus`, `History`), and Admin Workflows (`AdminDashboard`, `ServiceManagement`, `QueueManagement`, `Reports`).
- **Back-End REST API (`/server/src`):** Express + TypeScript modular routers (`/api/auth`, `/api/services`, `/api/queue`, `/api/history`, `/api/notifications`, `/api/reports`, `/api/smart`) with server-side validation and Role-Based Access Control (`requireAdmin`).
- **Persistent Database (`/server/src/db`):** SQLite RDBMS (`PRAGMA foreign_keys = ON`) with `UserCredentials`, `UserProfile`, `Service`, `Queue`, `QueueEntry`, and `NotificationHistory` tables, `bcryptjs` password encryption, and atomic transactions.
- **Automated Test Suite (`/server/tests`):** 7 Vitest + Supertest suites verifying unit logic, SQLite constraints, admin role guards, CSV/PDF exports, and Smart Wait insights.

---

## 2. Smart / AI-Assisted Feature Documentation

### Feature Name: Smart Wait-Time Predictor, Alternative Service Recommender & Notification Timing Advisor

1. **What Makes This Feature "Smart":**
   - **Priority-Aware & Historical Wait Estimation:** Unlike basic `(position - 1) × duration` formulas, `smartService.ts` inspects active queue entries by priority rank (`high > medium > low`) to calculate effective ahead-of-you queue load (counting higher/equal priority entries that will be served first) and blends it (`75% live priority load + 25% historical service average`) with historical completion times stored in SQLite (`QueueEntry`).
   - **Real-Time Congestion Detection & Alternative Recommender:** Automatically classifies queue load into `low`, `moderate`, or `high` congestion. Whenever a selected service is busy or closed, it scans all open campus services, ranks faster alternatives, and shows exact minutes saved (e.g., *"Switch to Registrar & Records — saves 25 min"*).
   - **Historical Off-Peak Window Advisor & Smart Notification Timing:** Analyzes historical `join_time` hours in `QueueEntry` to recommend low-traffic hours (`bestTimeWindow`) and dynamically computes lead-time alerts (`notificationLeadMinutes`, triggering an automatic `"Almost ready!"` persistent notification in `NotificationHistory` when a student moves within 15 minutes of service).

2. **How It Improves User Experience (UX):**
   - Students immediately see whether a line is congested before committing, can switch to a faster open department in one click inside `JoinQueue.tsx`, and get proactive alerts when their turn approaches instead of watching a static clock.

3. **How It Integrates with the Existing System:**
   - **Database Layer:** Queries live and historical `QueueEntry` + `Service` rows in SQLite.
   - **Backend API:** Exposes `GET /api/smart/overview` and `GET /api/smart/insights?serviceId=&priority=` (`server/src/routes/smartRoutes.ts`) plus smart notification triggers inside `POST /api/queue/serve-next`.
   - **Frontend UI:** Displays live Smart Insights inside [`UserDashboard.tsx`](src/pages/user/UserDashboard.tsx) and the interactive **Smart Queue Advisor** panel inside [`JoinQueue.tsx`](src/pages/user/JoinQueue.tsx).

---

## 3. Report Generation Example & Explanation (3 points)

### How Reports Are Generated
- Administrators navigate to **Reports (`/admin/reports`)** in the Admin View (`src/pages/admin/Reports.tsx`).
- Selecting optional filters (`Service`, `Status`, `Start Date`, `End Date`) queries `GET /api/reports/summary`.
- Clicking **Export CSV** or **Export PDF** calls `GET /api/reports/export?format=csv|pdf`:
  - **CSV Export (`formatReportAsCsv`):** Serializes KPIs, Service Activity stats, and User Participation records into an RFC-4180 compliant `.csv` download (`queuesmart-report.csv`).
  - **PDF Export (`formatReportAsPdfBuffer`):** Uses **PDFKit** (`pdfkit`) to render a multi-section binary PDF (`queuesmart-report.pdf`) with header metadata, applied filters, KPI metrics, service breakdown, and user queue history.

### Who Can Access Reports
- **Administrators Only (`role === 'admin'`):** Enforced by `requireAdmin` middleware (`server/src/middleware/adminAuth.ts`), which verifies `x-user-id` directly against `UserCredentials.role` in SQLite. Missing credentials return `401 Unauthorized`; student accounts return `403 Forbidden`.

### What Data the Report Includes
1. **Queue Usage Statistics (KPIs):** Total tickets, served count, waiting count, in-progress count, cancelled count, average wait time (min), completion rate (%), and priority mix (`high` / `medium` / `low`).
2. **Service Details & Queue Activity:** Service name, open/closed status, expected duration, priority, ticket volume, served/active/cancelled counts, and per-service average wait.
3. **User Queue Participation History:** Ticket ID, user name, email, student ID, service name, priority, final/current status, estimated wait, join timestamp, and visit notes.

### Example Generated Report (`docs/sample-queuesmart-report.csv` & `docs/sample-queuesmart-report.pdf`)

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

*(A matching binary PDF example generated by PDFKit is saved in [`docs/sample-queuesmart-report.pdf`](docs/sample-queuesmart-report.pdf).)*

---

## 4. Code Coverage Report (2 points)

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
   Duration  3.12s
```

| Category | Statement Coverage | Branch Coverage | Function Coverage | Line Coverage | Target Benchmark |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **All Backend & DB Files** | **89.16%** | **78.85%** | **94.20%** | **89.16%** | **≥ 70%–80% (PASSED)** |
| `src/db/` (SQLite & Repos) | **91.21%** | **83.89%** | **94.87%** | **91.21%** | DB Layer & Repositories |
| `src/services/` (Auth, Reports, Smart) | **90.87%** | **80.22%** | **93.33%** | **90.87%** | Core Business & Smart Logic |
| `src/middleware/adminAuth.ts` | **97.29%** | **83.33%** | **100.00%** | **97.29%** | Admin Role Guard |
| `src/routes/` (All REST Routers) | **83.88%** | **73.41%** | **75.00%** | **83.88%** | API Endpoints |
| `src/controllers/authController.ts` | **81.01%** | **64.28%** | **100.00%** | **81.01%** | Auth HTTP Handlers |

---

## 5. Team Contributions (3 points)

| Group Member Name | What is your contribution? | Discussion Notes |
| :--- | :--- | :--- |
| **Samuel Sabu** | Implemented persistent SQLite authentication (`UserCredentials`, `UserProfile`, `bcryptjs` encryption), server-side Admin RBAC guard (`requireAdmin`), the **Smart Wait-Time Predictor & Alternative Service Recommender** (`smartService.ts`, `/api/smart`, Smart Queue Advisor UI), and end-to-end user session integration across React views. Authored unit tests (`auth.test.ts`, `smart.test.ts`). | Coordinated API contracts, Admin access enforcement across reporting endpoints, and full-stack test integration achieving 89.39% backend coverage. |
| **Jordan** | Engineered the SQLite persistence layer for `Queue` and `QueueEntry` (`queueRepository.ts`), priority-aware + FIFO SQL ranking, atomic transactions (`joinQueue`, `leaveQueue`, `serveNext`, `reorderTicket`), and end-to-end queue route integration (`queueRoutes.ts`). Authored 80 unit & integration tests across `queueRepository.test.ts` and `queueRoutes.test.ts`. | Coordinated sequential ticket ID generation (`TICK-xxx`), in-progress counter state transitions, and priority wait-time recalculations. |
| **Chuka** | Designed and implemented SQLite CRUD persistence for `Service` (`serviceRepository.ts`, `serviceRoutes.ts`), database constraints (100-char name limit, positive duration), the **Admin Reporting Module** (`reportService.ts`, `reportRoutes.ts`, `Reports.tsx`) with **CSV & PDFKit exports**, and frontend service management integration. Authored `reports.test.ts` & service tests. | Coordinated open/closed queue status synchronization between `Service` and `Queue` tables and structured multi-filter analytics queries. |
| **Luis** | Built the central SQLite schema/seeding infrastructure (`database.ts`), persisted notification tracking (`notificationRepository.ts`, `notifRoutes.ts`) and queue history endpoints (`historyRoutes.ts`), smart lead-time `"Almost ready!"` notification triggers, and full coverage verification (`history_notif.test.ts`). | Coordinated test isolation via in-memory SQLite reset hooks and ensured historical analytics seed data supported reports & smart insights out of the box. |

---

## 6. Live Demo Run-of-Show Checklist (3 points)

1. **User Login & Queue Interaction (Samuel & Jordan):**
   - Sign in as `user@queuesmart.com` / `password123` -> view `UserDashboard` with persisted active reservation & Smart Campus Insights.
   - Open **Join Queue** -> switch priorities & services to show the **Smart Queue Advisor** updating congestion and recommending faster open alternatives -> join a queue -> view live position in **Queue Tracker**.
2. **Database Persistence Across Refresh (Samuel):**
   - Refresh the browser (`Cmd+R`) -> show that the active ticket, position, notifications, and history remain intact because all data loads from SQLite.
3. **Admin Service & Queue Management (Chuka & Jordan):**
   - Sign in as `admin@queuesmart.com` / `admin1234` -> toggle a service Open/Closed on `AdminDashboard`, add/edit a service on `ServiceManagement`, and click **Serve Next Student** / **Reorder** on `QueueManagement`.
4. **Smart Notification Trigger & Visit History (Luis):**
   - Observe the persisted `"Now serving..."` and `"Almost ready!"` notifications and confirm completed/cancelled tickets appear in **Visit History**.
5. **Admin Reporting & CSV/PDF Export (Chuka):**
   - Open **Reports (`/admin/reports`)** -> apply Service/Status filters -> click **Export CSV** and **Export PDF** and open the downloaded report.
