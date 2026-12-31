# GROUPWARE — Complete System & Project Knowledge Guide

> **Who is this guide for?**  
> Whether you are opening this project for the very first time with zero coding background, onboarding as a developer, or preparing a technical presentation/defense, this guide explains **every single part of GROUPWARE**—from the problem it solves in plain English down to every screen, formula, database collection, API endpoint, and security rule in the codebase.

---

## Table of Contents
1. [Welcome: What Problem Does GROUPWARE Solve?](#1-welcome-what-problem-does-groupware-solve)
2. [Big-Picture Architecture & Tech Stack](#2-big-picture-architecture--tech-stack)
3. [Complete Project File & Folder Map](#3-complete-project-file--folder-map)
4. [Accounts, Security Checks, Avatars & Dual-Role Mode](#4-accounts-security-checks-avatars--dual-role-mode)
5. [Step-by-Step User Journeys](#5-step-by-step-user-journeys)
6. [Deep Dive Into Every Core System Engine](#6-deep-dive-into-every-core-system-engine)
   - [6.1 Academic Classes, Smart Join Codes & AI Roster Verification](#61-academic-classes-smart-join-codes--ai-roster-verification)
   - [6.2 Team Formation & Smart Auto-Assign Engine](#62-team-formation--smart-auto-assign-engine)
   - [6.3 Class Tasks, Smart Deadlines & Private Per-Group Question Banks](#63-class-tasks-smart-deadlines--private-per-group-question-banks)
   - [6.4 Democratic Governance: Propose → Peer Vote → Commit & 5 MB Chunked Files](#64-democratic-governance-propose--peer-vote--commit--5-mb-chunked-files)
   - [6.5 Instructor Master Deliverables Desk & Gemini AI Grading](#65-instructor-master-deliverables-desk--gemini-ai-grading)
   - [6.6 Fair Assessment Math & Custom Grading Engines](#66-fair-assessment-math--custom-grading-engines)
   - [6.7 Tamper-Evident SHA-256 Audit Ledger](#67-tamper-evident-sha-256-audit-ledger)
   - [6.8 Multi-Channel Notifications (In-App, Telegram Bot & AfroMessage SMS)](#68-multi-channel-notifications-in-app-telegram-bot--afromessage-sms)
7. [Complete Firestore Database Schema](#7-complete-firestore-database-schema)
8. [Security Model & Access Rules](#8-security-model--access-rules)
9. [Complete Backend & Serverless API Reference](#9-complete-backend--serverless-api-reference)
10. [Setup, Environment Variables, Scripts & Deployment](#10-setup-environment-variables-scripts--deployment)
11. [Beginner Glossary](#11-beginner-glossary)

---

## 1. Welcome: What Problem Does GROUPWARE Solve?

### The Everyday Problem
In school and university group projects, almost everyone knows the same frustration:
- **Free-riding ("social loafing")**: Two students do 90% of the work while one teammate vanishes until submission day, yet everyone receives the same grade.
- **Unseen drafts & broken trust**: Teammates overwrite each other's files without permission, or one person quietly deletes someone else's section.
- **Guesswork grading**: When a teacher only sees the final PDF or slide deck, they have no fair, mathematical way to prove *who* proposed ideas, *who* reviewed teammates' work, and *how consistently* each person contributed.

### The GROUPWARE Solution (Plain-English Analogy)
Think of **GROUPWARE** like a **miniature parliamentary workspace + transparent bank ledger** for student teams:
1. **No one edits the final project directly.** Instead, if a student wants to add, edit, or delete part of the team's project, they submit a **Proposal** (like a bill in parliament).
2. **Teammates vote on every change.** Depending on the team's voting rule (Majority, Two-Thirds, or Unanimous), enough "Approve" votes automatically promote that proposal into the official **Master Deliverable**.
3. **Every action is stamped into a tamper-proof receipt book.** Each proposal, vote, commit, task submission, and final grade is hashed with **SHA-256 cryptography** so nobody—not even a group leader—can silently rewrite history.
4. **Teachers stay out of messy student drafts.** Instructors only inspect the team's **official Master Deliverables**, can run **Google Gemini AI compliance checks**, and use transparent **4-Pillar Grading Engines** to calculate fair individual suggested marks—while keeping final official grades strictly under instructor control.

---

## 2. Big-Picture Architecture & Tech Stack

### How the Pieces Connect
```text
┌───────────────────────────────────────────────────────────────────────────┐
│                         USER'S BROWSER (React 19 SPA)                     │
│  • Tailwind CSS 4.3 Obsidian UI + Dynamic Role Theme (Student / Teacher)  │
│  • Real-Time Firestore Listeners (onSnapshot) + Recharts Analytics        │
│  • Client-Side SHA-256 Web Crypto Verification + Printable PDF Transcripts│
└───────────────┬───────────────────────────────┬───────────────────────────┘
                │                               │
                │ HTTPS / WebSockets            │ fetch("/api/...")
                ▼                               ▼
┌───────────────────────────────┐ ┌─────────────────────────────────────────┐
│     FIREBASE PLATFORM         │ │   BACKEND API SERVER (Port 3000)        │
│  • Firebase Auth              │ │  • Local/Cloud Run: Express 4.21        │
│    (Email/Pass + Google)      │ │    (server.ts + Vite middleware in dev) │
│  • Named Enterprise Firestore │ │  • Serverless Production: /api/*.ts     │
│    (Real-time DB + Rules)     │ │    (Vercel Node Functions)              │
└───────────────────────────────┘ └───────┬─────────┬──────────┬────────────┘
                                          │         │          │
                      ┌───────────────────┘         │          └──────────────────┐
                      ▼                             ▼                             ▼
           ┌────────────────────┐      ┌────────────────────────┐     ┌───────────────────────┐
           │ Google Gemini API  │      │  Telegram Bot API      │     │ Cloudflare Turnstile  │
           │ (gemini-3.5-flash- │      │  & Webhook / Polling   │     │ & AfroMessage SMS API │
           │  lite Evaluations  │      │  (/start, /deadlines)  │     │ (Bot Protection & SMS)│
           │  & CSV Roster AI)  │      └────────────────────────┘     └───────────────────────┘
           └────────────────────┘
```

### Complete Technology Stack
| Layer | Technology | Version / Purpose |
| :--- | :--- | :--- |
| **UI Library** | React + TypeScript | React `19.0.0`, TypeScript `5.8.2` for type-safe modular UI |
| **Build Tool** | Vite | `8.3.0` fast bundler & dev server |
| **Styling** | Tailwind CSS | `4.3.1` (`@tailwindcss/vite`) with Nuzz-inspired Obsidian dark surfaces (`#0a0a0b`, `#141416`) |
| **Typography** | DM Sans & Geist Mono | Loaded via Google Fonts in `index.html` |
| **Charts** | Recharts | `3.11.0` for contributor breakdowns, equity curves, and rankings |
| **Icons** | Lucide React | `0.546.0` clean stroke icons across every module |
| **Database & Auth** | Firebase SDK | `12.10.0` (Firebase Auth + Named Enterprise Firestore Database) |
| **Backend Server** | Express.js + tsx | Express `4.21.2` (`server.ts`) serving `/api/*` + Vite in dev / `dist/` in prod |
| **Serverless Functions** | Vercel Functions | `/api/captcha/verify.ts` and `/api/telegram/*.ts` (`firebase-admin` `13.6.1`) |
| **AI Engine** | Google GenAI SDK | `@google/genai` `1.44.0` calling `gemini-3.5-flash-lite` via Interactions API |
| **Bot Defense** | Cloudflare Turnstile | Optional human verification widget during login/registration |
| **Messaging** | Telegram & AfroMessage | Real-time Telegram Bot alerts + Ethiopian/E.164 SMS notifications |
| **Security Linting** | ESLint + Firebase Rules Plugin | `eslint` `9.39.4` + `@firebase/eslint-plugin-security-rules` |

---

## 3. Complete Project File & Folder Map

Every file in the repository has a specific job. Here is the complete inventory:

### Root Configuration & Documentation
| File | What It Does |
| :--- | :--- |
| `package.json` | Lists all npm dependencies and scripts (`dev`, `build`, `lint`, `preview`, `start`) |
| `metadata.json` | App identity metadata ("GROUPWARE") and server-side Gemini API capability declaration |
| `.env.example` | Safe template listing every required/optional environment variable (zero real secrets) |
| `index.html` | Main HTML entry point, page title/OpenGraph tags, Google Fonts (`DM Sans`, `Geist Mono`) |
| `tsconfig.json` | TypeScript compiler settings (`react-jsx`, strict module resolution) |
| `vite.config.ts` | Vite bundler configuration with Tailwind plugin and `PORT=3000` setup |
| `eslint.config.js` | ESLint 9 flat config enforcing `@firebase/eslint-plugin-security-rules` on `firestore.rules` |
| `firebase-applet-config.json` | Active Firebase project ID, API key, auth domain, and named Firestore database ID |
| `firebase-blueprint.json` | Canonical JSON blueprint documenting all Firestore collections and schema structures |
| `firestore.rules` | Live 1,687-line Firestore security policy enforcing RBAC, immutability, and privacy |
| `server.ts` | Full-stack Express server hosting all `/api/*` routes + Vite dev middleware / static prod serving |
| `security_spec.md` | Security requirements specification (privacy, anti-gaming, immutability, CSV safety) |
| `docs/superpowers/specs/2026-12-31-task-questions-design.md` | Architecture & data design spec for per-group private task question banks |
| `PROJECT_KNOWLEDGE.md` | This comprehensive beginner-friendly reference guide |

### Serverless API Directory (`/api`)
| File | What It Does |
| :--- | :--- |
| `api/captcha/verify.ts` | Standalone Vercel serverless handler verifying Cloudflare Turnstile tokens |
| `api/telegram/status.ts` | Reports whether Telegram Bot integration is configured and shows bot username |
| `api/telegram/webhook.ts` | Receives Telegram messages (`/start`, `/help`, `/status`, `/deadlines`, `/settings`) via webhook |
| `api/telegram/check-link.ts` | Polling fallback when webhooks aren't set (matches `/start {uid}` to link chat IDs) |
| `api/telegram/send-test.ts` | Sends a sample test message to verify a user's linked Telegram chat |
| `api/telegram/send-event.ts` | Sends formatted, role-tagged Telegram notifications (`[Instructor]` / `[Student]`) |
| `api/telegram/send-deadline-reminders.ts` | Dispatches upcoming deadline warning messages to students over Telegram |

### Public Assets (`/public`)
| Path | What It Is |
| :--- | :--- |
| `public/avatars/01.svg` – `12.svg` | 12 built-in geometric/illustrated avatar SVGs selectable in profile settings |
| `public/GROUPWARE_Project_Knowledge.pdf` | Earlier exported PDF knowledge artifact |

### Source Code Core (`/src` & `/src/lib` & `/src/context`)
| File | What It Does |
| :--- | :--- |
| `src/main.tsx` | React root mount wrapped in `ErrorBoundary` and `AuthProvider` |
| `src/index.css` | Global Tailwind v4 theme variables, Obsidian dark palette, and `[data-role]` theme tokens |
| `src/App.tsx` | Main application shell: navigation, dual-role switcher, real-time Firestore listeners, views, and notification aggregator |
| `src/context/AuthContext.tsx` | Manages Firebase Auth state, email verification gate, user profile doc, Teacher Invite redemption, and role switching |
| `src/lib/types.ts` | Central TypeScript interfaces for Users, Classes, Teams, Tasks, Questions, Grading Engines, Proposals, Votes, Elements, Audit Logs, and Notifications |
| `src/lib/firebase.ts` | Initializes Firebase app, Auth (with resilient persistence cascade), and named Enterprise Firestore database |
| `src/lib/firestoreErrors.ts` | Wraps Firestore failures with readable context (`OperationType`, auth claims, path) for safe debugging |
| `src/lib/classroomService.ts` | All Academic Class, Join Code (`resolveAndApplyCode`), Join Request, AI CSV Roster approval, Team Creation/Joining, and Class Task creation logic |
| `src/lib/autoAssign.ts` | Pure deterministic 3-pass team assignment planner (`computeAutoAssignPlan`: random/alphabetical, spread/small_group, layout locks) |
| `src/lib/taskQuestionService.ts` | Smart deadline splitting, balanced round-robin random assignment, Question Bank CRUD, private per-group assignment syncing, and 5 MB chunked task attachments |
| `src/lib/groupwareService.ts` | Workspace proposals, voting & quorum auto-commit, Master Deliverable queries, 5 MB file chunking, instructor grading, and audit ledger appending |
| `src/lib/gradingEngineService.ts` | Custom Grading Engine library CRUD, `Custom A` / `Custom B` auto-namer, weight normalizer, and task grading engine switching |
| `src/lib/assessmentMath.ts` | Exact 4-pillar contribution formulas, consistency score, linear/dampened/tiered equity curves, Gini coefficient, and Largest-Remainder `0.1`-mark rounding |
| `src/lib/geminiEval.ts` | Frontend bridge calling `/api/ai/evaluate` for structured Gemini AI deliverable scoring |
| `src/lib/categories.ts` | Defines all 18 deliverable element categories organized under 8 academic subject domains |
| `src/lib/diff.ts` | Line- and sentence-level Longest Common Subsequence (LCS) diff engine for proposal change previews |
| `src/lib/crypto.ts` | Web Crypto SHA-256 hashing and full client-side hash-chain verification (`GENESIS_HASH` to latest log) |
| `src/lib/notificationService.ts` | Creates and streams dual in-app notifications (`users/{uid}/notifications` + `workspaces/{id}/notifications`) with role targeting |
| `src/lib/telegramService.ts` | Client helpers for Telegram deep-linking, polling checks, event notifications, and deadline alerts |
| `src/lib/smsService.ts` | Client helpers for Ethiopian/E.164 phone normalization, GSM-7 160-char sanitization, and AfroMessage SMS delivery |

### UI Components (`/src/components`)
| File | What It Does |
| :--- | :--- |
| `AuthScreen.tsx` | Email/Password + Google Sign-In/Sign-Up screen with optional Teacher Invite Code & Turnstile CAPTCHA |
| `VerifyEmailScreen.tsx` | Verification holding gate allowing resend, status refresh, or sign-out until email is confirmed |
| `TurnstileWidget.tsx` | Embeds Cloudflare Turnstile verification widget and passes token to backend |
| `ErrorBoundary.tsx` | Catches unexpected React crashes and displays a friendly recovery UI |
| `GroupwareLogo.tsx` | Custom vector brand mark for GROUPWARE |
| `Avatar.tsx` & `AvatarPicker.tsx` | Displays user avatars (12 built-in SVG presets, custom image URLs, or monogram fallback) and lets users pick/update theirs |
| `EditProfileModal.tsx` | Lets users update display name, student/staff ID, avatar, and (for instructors) public teacher bio |
| `TeacherProfileModal.tsx` | Read-only modal showing an instructor's bio, office hours, expertise, and contact notes to students |
| `WorkspaceModal.tsx` | Role-themed **"Join Class or Team"** 1-box code entry modal (`CLS-`, `GRP-`, or `GW-` codes) |
| `OverviewView.tsx` | Dispatcher rendering `InstructorDashboard`, `TeamLeadDashboard`, or `StudentDashboard` based on active role |
| `dashboards/InstructorDashboard.tsx` | Teacher command center: classes, pending join approvals, upcoming deadlines, recent team deliverables |
| `dashboards/StudentDashboard.tsx` | Student home: enrolled classes, active team status, upcoming deadlines, personal voting & contribution summary |
| `dashboards/TeamLeadDashboard.tsx` | Enhanced student dashboard for Team Leads showing team capacity, invite code sharing, and peer momentum |
| `ClassesView.tsx` | Complete Class & Team lifecycle hub (create/manage classes, join codes, AI CSV roster approval, team creation, Auto-Assign modal, rules, and Class Tasks integration) |
| `tasks/ClassTasksSection.tsx` | Lists class tasks, lets instructors create/edit/delete tasks, manage Question Banks, switch grading engines, and assign per-group prompts |
| `tasks/TaskFormModal.tsx` | Multi-section task creation/edit modal (title, instructions, max marks, Smart Deadline, Grading Engine, Group Layout, Shared vs. Per-Group Question Bank) |
| `tasks/TaskDetailModal.tsx` | Inspects task instructions, downloads chunked attachments, manages private per-group Question Bank & Balanced Random Assign, and swaps a team's question |
| `tasks/SmartDeadlinePicker.tsx` | Date & time picker defaulting to `23:59` with past-deadline validation and quick presets |
| `ProposalsView.tsx` | **Students**: Proposal queue, peer voting, diff comparison, and file attachments. **Instructors**: Committed Master Deliverables review desk with Gemini AI evaluation & quick grading |
| `ProposalModal.tsx` | Form to draft a new Create/Modify/Delete proposal with category, complexity weight (1–5), diff preview, final-submission toggle, and up to 3 attachments (<=5 MB) |
| `AssessmentView.tsx` | Fair Assessment & Grading console: 4-pillar weights, 3 equity curves, free-rider slider, Recharts graphs, official teacher marks/feedback, PDF Transcript & CSV Export |
| `GradingEnginesPanel.tsx` | Dedicated teacher view to create, auto-name (`Custom A`, `Custom B`...), edit, delete, and preview reusable Grading Engines |
| `LeaderboardView.tsx` | **Teachers**: Class/Team rankings across teams. **Students**: Team standings & individual contribution comparison |
| `AuditTrailView.tsx` | Live SHA-256 hash-chained activity ledger with 1-click integrity verification (`VALID` / `TAMPERED`) and JSON export |
| `SettingsView.tsx` | **Account**, **Telegram Alerts** (deep-link + live polling/test), **SMS Notifications** (phone validation + test), **Workspace Governance** (Team Lead/Teacher rules), and **Role Mode** toggle |

---

## 4. Accounts, Security Checks, Avatars & Dual-Role Mode

### 4.1 Sign-Up, CAPTCHA & Email Verification
1. **Authentication Options (`AuthScreen.tsx`)**:
   - Users can register or sign in with **Email + Password** or **Continue with Google**.
   - **Teacher Invite Code (Optional at Sign-Up or Later)**: During registration (or later in Settings), entering a valid code stored in `teacherInviteCodes/{code}` promotes the account to hold instructor privileges (`role: 'instructor'`, `isInstructorEligible: true`).
   - **Cloudflare Turnstile CAPTCHA**: When `VITE_TURNSTILE_SITE_KEY` is configured, `TurnstileWidget` proves the visitor is human; the backend verifies the token via `POST /api/captcha/verify` before permitting sign-up/login actions.
   - **Auth Persistence Cascade (`firebase.ts`)**: Firebase Auth attempts `browserLocalPersistence` first, gracefully falls back to `browserSessionPersistence`, and finally `inMemoryPersistence` so mobile browsers or strict privacy tabs never hang on timeouts.
2. **Mandatory Email Verification (`VerifyEmailScreen.tsx`)**:
   - New email/password accounts cannot enter the main app—or write any profile/class records in Firestore—until `user.emailVerified === true`.
   - `VerifyEmailScreen` provides **Resend Verification Email**, **I've Verified — Check Status**, and **Sign Out**.
   - `firestore.rules` double-enforces this with `isVerified()` on database writes, preventing unverified bots from creating profiles or joining classes.

### 4.2 Dual-Role Isolation & Dynamic Theme Colors
GROUPWARE supports **Dual-Role Mode** (`activeMode`: `'instructor' | 'student'`):
- An instructor can toggle between **Instructor Mode** and **Student Mode** inside `SettingsView` (persisted both in `localStorage` as `gw_active_mode_{uid}` and in Firestore `users/{uid}.activeRoleMode`).
- **Why this is awesome**: A teacher can click into Student Mode to experience the exact learner portal (joining a test class, submitting proposals, voting) without ever colliding with their teaching data.
- **Strict Mode Isolation (`App.tsx`)**:
  - In **Instructor Mode**, the app loads *only* classes created by the instructor (`instructorId == uid`) and workspaces where their role is `'instructor'`.
  - In **Student Mode**, the app loads *only* classes where they are an enrolled student and workspaces where they are a student/lead.
- **Role-Based Visual Themes (`<html data-role="...">` in `src/index.css`)**:
  - **Student / Team Lead Theme (`data-role="student"`)**: Signature **Emerald Green** (`#71d167` / Tailwind `emerald-500`) buttons, active pills, badges, and highlights.
  - **Instructor Theme (`data-role="instructor"`)**: Signature **Sky Blue** (`#6ec9d4` / Tailwind `sky-500`) buttons, active tabs, and teacher controls.
  - Notice that *every* shared modal—including the **"Join Class or Team"** code modal (`WorkspaceModal.tsx`)—automatically inherits the active role's accent color so students always see matching emerald buttons and teachers see matching sky-blue buttons.

### 4.3 Navigation Layout by Role
- **Instructor Sidebar (`Teacher Workspace`)**:
  1. `Dashboard` (`OverviewView` → `InstructorDashboard`)
  2. `My Classes` (`ClassesView`)
  3. `Master Deliverables` (`ProposalsView` in Instructor Review Desk mode)
  4. `Grading Engine` (`GradingEnginesPanel`)
  5. `Class Rankings` (`LeaderboardView`)
  6. `Audit Ledger` (`AuditTrailView`)
  - *Bottom Profile Popover*: `Edit Profile`, `Settings`, `Telegram Alerts`, `Sign Out`.
- **Student / Team Lead Sidebar (`Student Portal` or `Team Lead Portal`)**:
  1. `My Progress` (`OverviewView` → `StudentDashboard` or `TeamLeadDashboard`)
  2. `Enrolled Classes` (`ClassesView`)
  3. `Proposals & Votes` (`ProposalsView` in Student Peer Governance mode)
  4. `My Grades` (`AssessmentView`)
  5. `Team Standings` (`LeaderboardView`)
  6. `Activity Proof` (`AuditTrailView`)
  - *Quick Actions*: **`+ Join Class / Team`** button (opens `WorkspaceModal`) and quick access to view the class instructor's profile bio (`TeacherProfileModal`).
  - *(Note: Standalone non-class workspace creation modals and buttons have been intentionally removed from the UI so that every project workspace cleanly belongs to an academic class and team.)*

### 4.4 Custom Avatars & Profiles (`AvatarPicker.tsx`, `EditProfileModal.tsx`)
- Every user can choose from **12 built-in SVG avatars** (`/public/avatars/01.svg` through `12.svg`), paste a custom HTTPS image URL, or rely on clean initials if unset.
- Profiles also hold `displayName`, optional `studentId`, and (for teachers) rich instructor fields (`bio`, `officeHours`, `department`, `contactEmail`).

---

## 5. Step-by-Step User Journeys

### Journey A: Instructor — Running a Course From Setup to Final Grades
1. **Create a Account & Enter Teacher Workspace**: Sign up (or redeem a Teacher Invite Code), verify email, and ensure mode is **Instructor**.
2. **Create a Class (`My Classes`)**: Enter class title (e.g., *Software Engineering CS-301*), academic term, description, and either keep the auto-generated join code (`CLS-XXXXX`) or type a memorable custom code (`CS301-FALL`). Optionally upload or paste your **CSV Student Roster**.
3. **Approve Students**:
   - Students enter your class code and wait in **Pending Join Requests**.
   - Approve them one by one, click **Approve All** (processes in batches of 75), or click **Verify with Gemini AI / Roster Auto-Control** to instantly approve every student matching your uploaded CSV!
4. **Configure Group Rules & Form Teams**:
   - Let students self-form teams (`allowStudentCreateGroup: true` within min/max limits, e.g., 3–5 members), OR open **Auto-Assign Unassigned Students** (`ClassesView`) to split everyone into balanced groups automatically (Random or A–Z, optionally locking teams afterward).
5. **Create Custom Grading Engines (`Grading Engine`)**:
   - Keep the built-in **Default** (`40% Proposals / 25% Weighted Commits / 25% Reviews / 10% Consistency`, Linear curve) or build custom presets—leave the name blank and GROUPWARE auto-names them **Custom A**, **Custom B**, etc.
6. **Publish Class Tasks (`My Classes` → Class Tasks)**:
   - Set task title, instructions, max marks (e.g., `100`), **Smart Deadline** (defaults to `23:59` and blocks past times), pick your **Grading Engine**, and choose either a **Shared Question** (same brief for all groups) or a **Private Per-Group Question Bank** (upload multiple distinct cases/questions and click **Random Assign** so each group gets its own secret prompt!).
7. **Review Master Deliverables & Run AI Check (`Master Deliverables`)**:
   - Open a team's workspace and click any **Master Deliverable** committed by students (you never see messy drafts!). Click **Evaluate with Gemini AI** to get a compliance score, strengths, weaknesses, and rubric notes, or enter a quick deliverable grade.
8. **Finalize Official Grades (`My Grades` / Assessment Console & `Audit Ledger`)**:
   - Review each member's 4-pillar breakdown and **Suggested Mark**, spot any **Free-Rider Flags**, record **Official Teacher Marks & Feedback**, export a **CSV Gradebook** or **Printable PDF Transcript**, and verify the **SHA-256 Audit Ledger** is `VALID`.

### Journey B: Student / Team Lead — From Joining a Class to Defending Your Grade
1. **Join a Class (`+ Join Class / Team`)**:
   - Enter your instructor's class code (`CLS-XXXXX`) or open an invite link (`?code=CLS-XXXXX`). Your status becomes **Pending Approval** until the instructor (or roster auto-check) admits you.
2. **Join or Create a Team**:
   - Once approved in the class, either create a new team (making you **Team Lead**, receiving a `GRP-XXXXX` team code to share) or enter a teammate's `GRP-XXXXX` code into the very same **`+ Join Class / Team`** box to join atomically.
3. **Check Your Class Task & Secret Group Prompt**:
   - Open your class's **Tasks** section to see upcoming deadlines (highlighted when `< 48 hours` remain), download task files, and view either the shared brief or your team's private assigned question.
4. **Submit Proposals & Upload Files (`Proposals & Votes`)**:
   - Draft a **Create**, **Modify**, or **Delete** proposal: pick from 18 categories, assign a Complexity Weight (`1–5`), write a clear rationale, preview the text **Diff**, optionally toggle **Final Submission**, and attach up to 3 files (up to `5 MB` each).
5. **Vote on Teammates' Work**:
   - Read teammates' proposals and cast **Approve** or **Reject** (1 vote per member; you can never vote on your own proposal). Once votes hit the team's quorum (e.g., Strict Majority = `floor(N/2) + 1`), the proposal automatically commits to **Master Deliverables** and adds a SHA-256 block to **Activity Proof**!
6. **Track Fairness & Export Proof (`My Grades` & `Activity Proof`)**:
   - Watch your live 4-pillar score, equity comparison, peer-review activity, official teacher marks, and verifiable cryptographic receipt log—plus connect **Telegram Alerts** in `Settings` so you never miss a vote or `23:59` deadline.

---

## 6. Deep Dive Into Every Core System Engine

### 6.1 Academic Classes, Smart Join Codes & AI Roster Verification
Implemented in `src/lib/classroomService.ts`:

- **One-Box Smart Code Resolver (`resolveAndApplyCode`)**:  
  Students don't have to guess which modal to open for different codes. Entering *any* code in `WorkspaceModal` (or arriving with `?code=`, `?class_code=`, or `?invite=` in the URL) checks three lookup tables in order:
  1. `classCodes/{CODE}` → Submits a `pending` enrollment request to `classes/{classId}/joinRequests/{uid}` + mirrors it to `users/{uid}/classJoinRequests/{classId}`.
  2. `teamJoinCodes/{CODE}` → Runs `joinClassTeamTransactional` to place the already-approved student straight into that specific team.
  3. `inviteCodes/{CODE}` → Legacy/direct workspace invitation fallback (`GW-...`).
- **Custom or Auto Class Codes**: Instructors can auto-generate a `CLS-XXXXX` code (excluding confusing characters like `0/O`, `1/I/L`) or pick a custom code (3–24 uppercase alphanumeric/hyphen characters), safely reserving it via a Firestore transaction so two classes never collide.
- **CSV Roster & Gemini AI Verification**:
  - Instructors can upload a `.csv` file (max `5 MB` file picker, storing up to `100 KB` CSV text inside `classes/{classId}.rosterCsv`) or paste rows of student names/emails.
  - Clicking **AI Verify Roster** sends pending join requests + the CSV roster to `POST /api/ai/verify-roster` (which uses Gemini or deterministic email/name matching) and automatically approves verified matches with `approvedBy: 'ai_auto'`.
- **Batch Approval**: Clicking **Approve All** loops through pending students in chunks of **75** (safely beneath Firestore's 500-operation batch limit) and updates class request docs, user enrollment records, and student notifications together.

### 6.2 Team Formation & Smart Auto-Assign Engine
Implemented in `src/lib/autoAssign.ts` and `src/lib/classroomService.ts`:

- **Self-Service Team Creation & Transactional Joining**:
  - When `allowStudentCreateGroup` is enabled, an approved student creates a team (`classes/{classId}/teams/{teamId}`), gets a `GRP-XXXXX` code, automatically provisions a linked project workspace (`workspaces/{wsId}`, default `maxMarks: 50`, `40/25/25/10` weights, `linear` curve, `strict_majority` quorum), and becomes `teamRole: 'lead'`.
  - When a classmate joins via `joinClassTeamTransactional`, Firestore runs an **atomic transaction** verifying: (a) the student is approved in the class, (b) the student isn't already in another team in the same class, (c) the team isn't locked (`isLocked`), and (d) `memberCount < maxMembers`. No race condition can ever overfill a group!
- **3-Pass Deterministic Auto-Assign Engine (`computeAutoAssignPlan`)**:  
  For instructors who want to group all unassigned students in one click, `autoAssign.ts` computes a live preview before writing anything:
  - **Group Sizing**: Configurable Min (`2–20`) and Max (`2–20`) limits, OR choose **"Use first group layout"** to match existing group rules.
  - **Ordering**: **Random** (Fisher-Yates unbiased shuffle) or **Alphabetical (A–Z)** by display name.
  - **Pass 1 (`fillExistingOpen`)**: Optionally tops up existing unlocked groups up to `maxMembers` first.
  - **Pass 2 (New Groups)**: Forms `floor(remaining / maxMembers)` new groups and inspects any leftover students (`rem`):
    - **Remainder Mode `'spread'`**: Spreads leftovers backwards across groups or balances from existing full groups so *no* group ends up smaller than `minMembers` (when mathematically feasible).
    - **Remainder Mode `'small_group'`**: Puts remaining students into one smaller group (or marks them unassigned if a small group isn't feasible).
  - **Lock After Grouping**: Optional checkbox to immediately freeze all teams (`isLocked: true`) once assigned.

### 6.3 Class Tasks, Smart Deadlines & Private Per-Group Question Banks
Implemented in `src/lib/taskQuestionService.ts` and `/src/components/tasks/*`:

- **Smart Deadline Picker (`SmartDeadlinePicker.tsx`)**:
  - Splits ISO timestamps into local `date` (`YYYY-MM-DD`) and `time` (`HH:mm`), defaulting the time to **`23:59`** (`splitDeadlineParts`, `combineDeadlineParts`).
  - Validates `isDeadlineInPast` so instructors cannot accidentally assign a deadline that already passed.
- **Two Question Assignment Modes**:
  1. **`shared` Mode**: One prompt/brief + optional attachment shared with every student in the class.
  2. **`per_group` Mode (Private Question Bank)**:
     - The instructor builds a Question Bank (`classes/{classId}/tasks/{taskId}/questions/{questionId}`), each with its own title, instructions, and optional attachment (up to `5 MB`).
     - **Strict Security Isolation**: Students and Team Leads are **blocked by Firestore Rules** from reading the `questions` bank or seeing other teams' assignments! A student can read *only* `classes/{classId}/tasks/{taskId}/assignments/{myTeamId}` (the single prompt assigned to their group).
- **Balanced Round-Robin Random Assign (`buildBalancedRandomAssignments`)**:
  - Shuffles both the list of target teams and the list of questions using Fisher-Yates, then assigns questions round-robin (`shuffledQuestions[i % Q]`). If there are 8 teams and 4 questions, every question goes to exactly 2 teams—never uneven clustering!
  - Works in two scopes: **`unassigned`** (only teams without a question yet) or **`all`** (re-deals across every team), with a live **preview table** before committing.
- **Live Question Sync & Privacy-Safe Alerts**:
  - Editing a question in the bank offers a **"Sync to assigned groups"** option that updates every team currently holding that question (`sourceQuestionId == questionId`).
  - Whenever a shared task prompt changes, an assigned question is updated, or a team's question is swapped, GROUPWARE notifies the affected students—**without putting secret question text inside the notification body**.

### 6.4 Democratic Governance: Propose → Peer Vote → Commit & 5 MB Chunked Files
Implemented in `src/lib/groupwareService.ts`, `src/lib/categories.ts`, and `src/lib/diff.ts`:

- **18 Categories Across 8 Academic Subject Domains (`categories.ts`)**:
  - *Engineering & Tech*: `Architecture`, `Code`, `API / Schema`, `Testing`
  - *Design & Media*: `UI / Design`, `Diagram / Visual`, `Presentation`
  - *Research & Writing*: `Research`, `Writing / Report`, `Literature Review`, `Data Analysis`
  - *Business & Strategy*: `Strategy`, `Financial Model`, `Marketing`
  - *Science & Lab*: `Experiment`, `Calculations`
  - *Project Ops*: `Documentation`, `Timeline / Plan`
- **Proposal Fields (`ProposalModal.tsx`)**:
  - `type`: `create` (new deliverable), `modify` (edits an existing Master Deliverable with LCS diff), or `delete` (retires an existing deliverable).
  - `weight`: Complexity score from **`1` (Minor tweak) to `5` (Major milestone)**.
  - `rationale`: Explanation justifying why the team should approve it.
  - `isFinalSubmission`: Marks the deliverable as ready for final instructor evaluation.
  - **Line/Sentence Diff (`diff.ts`)**: Computes a Longest Common Subsequence (LCS) line diff (falling back to sentence diff for dense paragraphs) so voters immediately see green additions and red removals.
- **Voting Rules & Quorum (`computeRequiredApprovals`)**:  
  Let `N` be the number of **student/lead** voting members in the workspace (instructors never vote):
  - **`strict_majority`** (default): `Math.floor(N / 2) + 1` (e.g., 3 of 4, 2 of 3, 1 of 1).
  - **`two_thirds`**: `Math.max(1, Math.ceil((2 * N) / 3))` (e.g., 3 of 4, 4 of 5).
  - **`unanimous`**: `N` (every single teammate must approve).
- **Anti-Gaming Voting Guardrails**:
  - Each member gets **1 immutable vote** (`votes/{voterUid}` cannot be changed or deleted after casting).
  - **Self-voting is impossible**: Blocked in the UI, rejected in `castProposalVote`, and rejected at the database level by `firestore.rules` (`proposerId != request.auth.uid`).
  - Once `approveCount >= requiredApprovals`, the proposal automatically flips to `committed`, creates/updates/deletes the corresponding `elements/{elementId}` Master Deliverable (incrementing `version`), and records a SHA-256 audit log entry.
  - Once `rejectCount >= requiredApprovals`, it flips to `rejected`.
- **Up to 5 MB File Attachments Without External Storage Buckets**:
  - Users can attach up to **3 files per proposal** (max `5 MB` each).
  - Files whose base64 Data URL is `<= 600,000` characters (`~450 KB` binary) in proposals—or `<= 550,000` chars in class tasks—are stored **directly inline** on the document (`isChunked: false`).
  - Larger files up to `5 MB` are automatically sliced into **`550,000`-character Firestore subcollection chunks** (`chunks/{0..N}`, max 25 chunks for proposals / 30 chunks for tasks), committed in `writeBatch` groups of 5, and seamlessly reassembled when anyone clicks **Download / Preview**.

### 6.5 Instructor Master Deliverables Desk & Gemini AI Grading
Implemented in `src/components/ProposalsView.tsx` (Instructor mode) and `src/lib/geminiEval.ts`:

- **Teacher Proposal Blindness**: In Instructor mode, `App.tsx` does **not** subscribe to `proposals`, and `firestore.rules` forbids instructors from reading `proposals`. Instructors never get bogged down in half-baked arguments or unapproved student drafts.
- **Master Deliverables Review**: Instructors inspect only committed `elements/{id}` (filtered by final submissions or all committed sections, showing contributor history, version numbers, complexity weight, and downloadable attachments).
- **Gemini AI Evaluation (`POST /api/ai/evaluate`)**:
  - Calls **`gemini-3.5-flash-lite`** via the `@google/genai` Interactions API (`ai.interactions.create`).
  - Evaluates the deliverable's title, category, description, and content against the workspace prompt/context and returns structured JSON:
    - `complianceScore` (`0–100`)
    - `qualityTier` (`Exemplary`, `Proficient`, `Developing`, `Insufficient`)
    - `rubricAlignment`, `strengths[]`, `weaknesses[]`, `summary`
  - Works strictly with server-side `GEMINI_API_KEY` (never exposed to the browser).
- **Quick Deliverable Marks**: Teachers can also record an official deliverable-level mark and feedback right from the review desk, stored in `elements/{id}.instructorMark` and logged to the SHA-256 Audit Ledger.

### 6.6 Fair Assessment Math & Custom Grading Engines
Implemented in `src/lib/assessmentMath.ts`, `src/lib/gradingEngineService.ts`, `src/components/AssessmentView.tsx`, and `src/components/GradingEnginesPanel.tsx`.

#### How Suggested Individual Marks Are Calculated (Exact Formulas)
Only **student/lead** voting members are scored (`N` students). Suppose the team project is worth **`maxMarks`** (e.g., `50` or `100` marks).

1. **Normalize the 4 Pillar Weights**:  
   Suppose the chosen Grading Engine specifies weights $(w_P, w_C, w_R, w_Q)$. If their total $W = w_P + w_C + w_R + w_Q > 0$, each is normalized to $w'_i = w_i / W$ (default engine: **40% Proposals / 25% Weighted Commits / 25% Peer Reviews / 10% Consistency**).

2. **Compute Each Member $i$'s 4 Raw Scores & Team Shares**:
   - **Pillar 1 — Proposals Created ($P_i$)**: Count of proposals created by member $i$.  
     $$\text{share}_{P,i} = \frac{P_i}{\sum_{j=1}^N P_j}$$
   - **Pillar 2 — Weighted Commits ($C_i$)**: Rewards approved work scaled by complexity (`weight` 1–5):  
     $$C_i = (\text{proposalsCommitted}_i \times 1.5) + \text{weightedImpact}_i$$  
     $$\text{share}_{C,i} = \frac{C_i}{\sum_{j=1}^N C_j}$$
   - **Pillar 3 — Peer Reviews Cast ($R_i$)**: Number of teammate proposals member $i$ voted on.  
     $$\text{share}_{R,i} = \frac{R_i}{\sum_{j=1}^N R_j}$$
   - **Pillar 4 — Consistency ($Q_i$)**: Combines approval reliability with minimum participation ramp:  
     Let $\text{activeEvents}_i = P_i + R_i$, $\text{resolved}_i = \text{proposalsCommitted}_i + \text{proposalsRejected}_i$.  
     - If $\text{activeEvents}_i = 0$: $\text{raw}_i = 0$.
     - Otherwise:  
       $$\text{approvalRatio}_i = \begin{cases} \frac{\text{proposalsCommitted}_i}{\text{resolved}_i} & \text{if } \text{resolved}_i > 0 \\ 0.65 & \text{if } \text{resolved}_i = 0 \text{ (neutral pending baseline)} \end{cases}$$  
       $$\text{engagementFactor}_i = \min\!\left(1,\; \frac{\text{activeEvents}_i}{4}\right)$$  
       $$\text{raw}_i = 0.7 \cdot \text{approvalRatio}_i + 0.3 \cdot \text{engagementFactor}_i$$  
     $$\text{share}_{Q,i} = \frac{\text{raw}_i}{\sum_{j=1}^N \text{raw}_j}$$
   *(Edge case: If an entire team has 0 activity on a pillar, everyone gets an equal share $1/N$ on that pillar so math never divides by zero. If a student has zero activity across all pillars, their composite stays `0` when others worked.)*

3. **Raw Composite Score**:  
   $$\text{rawComposite}_i = w'_P \cdot \text{share}_{P,i} + w'_C \cdot \text{share}_{C,i} + w'_R \cdot \text{share}_{R,i} + w'_Q \cdot \text{share}_{Q,i}$$

4. **Apply the Selected Equity Curve** (re-normalized so all curves sum to `1.0` = `100%`):
   - **`linear` (Direct Merit)**: $\text{curved}_i = \text{rawComposite}_i$ — strictly proportional to contribution.
   - **`dampened` (Compressed Spread)**: $\text{curved}_i = (\text{rawComposite}_i)^{0.72}$ — narrows huge gaps between top superstars and solid contributors.
   - **`tiered` (30% Baseline Floor + 70% Merit)**: $\text{curved}_i = 0.30 \cdot \frac{1}{N} + 0.70 \cdot \text{rawComposite}_i$ — guarantees 30% equal base credit for team membership while scaling 70% by merit.

5. **Exact Rounding to 0.1 Marks (Largest-Remainder Method)**:  
   Standard rounding (`Math.round`) can make marks add up to `49.9` or `50.1` instead of `50.0`. GROUPWARE uses **Hamilton's Largest-Remainder Method**:
   - Converts `maxMarks` into tenths: $T = \text{round}(\text{maxMarks} \times 10)$.
   - Assigns $\lfloor \text{exactShare}_i \cdot T \rfloor$ tenths to each student.
   - Distributes any remaining tenths one by one to students with the largest leftover decimal remainders.
   - Result: **Every student's rounded mark sums to *exactly* `maxMarks`** (e.g., `50.0 / 50.0`).

6. **Equity & Warning Diagnostics**:
   - **Gini Coefficient (`0.00` to `1.00`)**: Measures overall team inequality (`0` = perfectly equal work, closer to `1` = one person carrying the whole team).
   - **Standing Badges**:
     - `leading`: $\text{share}_i \ge 1.15 \times \text{equalShare}$
     - `on_track`: between thresholds
     - `below_baseline`: $\text{share}_i < 0.55 \times \text{equalShare}$
   - **Free-Rider Alert Threshold**: Adjustable slider in `AssessmentView` (`5%` to `35%`, default `15%`) highlighting any member whose share falls below the alert line.

#### Custom Grading Engines (`GradingEnginesPanel.tsx` & `gradingEngineService.ts`)
- Built-in **Default Engine** (`40 / 25 / 25 / 10`, `linear`) is always available.
- Instructors can create unlimited reusable grading engines stored at `users/{uid}/gradingEngines/{engineId}`:
  - Leaving the name blank automatically assigns **`Custom A`**, **`Custom B`**, ..., **`Custom Z`**, **`Custom AA`** via `indexToLetterLabel`.
  - Instructors can edit names, descriptions, pillar weights (with live normalization preview), and equity curves anytime.
  - When creating a **Class Task** (`TaskFormModal`), a dropdown lets the instructor pick any saved Grading Engine (or leave it on `Default`), and stores an immutable `gradingEngineSnapshot` on the task—yet still lets them swap the engine later right inside the class task card or detail modal!

#### Official Final Marks vs. Suggested Marks
- Calculated algorithmic marks are strictly **advisory guidance**.
- **Official Final Marks** (`members/{uid}.instructorFinalMark` & `instructorFeedback`, plus overall `evaluations/instructor`) can **only** be saved by the workspace instructor—enforced both in UI and `firestore.rules`.
- Both teachers and students can export **CSV Scorecards** (protected against Excel formula injection `=`, `+`, `-`, `@`) and **Printable PDF Evaluation Transcripts**.

### 6.7 Tamper-Evident SHA-256 Audit Ledger
Implemented in `src/lib/crypto.ts`, `src/lib/groupwareService.ts`, and `src/components/AuditTrailView.tsx`:

- **How the Chain Works**:
  - Block #0 starts from `GENESIS_HASH` = 64 zeros (`"0000000000000000000000000000000000000000000000000000000000000000"`).
  - Every new event builds a deterministic pipe-delimited payload:  
    `prevHash|action|actorId|targetType|targetId|weightPoints|summary`
  - It computes `hash = SHA-256(payload)` and stores `{ prevHash, hash, action, actorId, actorName, targetType, targetId, summary, weightPoints, timestamp }` in `workspaces/{wsId}/auditLogs/{logId}`.
- **Why Nobody Can Cheat It**:
  - `firestore.rules` sets `allow update, delete: if false;` on all `auditLogs`—even the instructor cannot edit or erase a historical entry.
  - If anyone ever altered a single letter of an old database record externally, its SHA-256 hash would no longer match, breaking every subsequent `prevHash` link down the chain.
  - Clicking **Verify Ledger Integrity** checks every block sequentially via Web Crypto (or `POST /api/audit/verify`) and displays either **VALID** or the exact broken entry index. Logs can also be exported as JSON.

### 6.8 Multi-Channel Notifications (In-App, Telegram Bot & AfroMessage SMS)
1. **In-App Notification Bell (`notificationService.ts`, `App.tsx`)**:
   - Subscribes to both personal notifications (`users/{uid}/notifications`, strictly filtered by `targetMode: 'student' | 'instructor'` so teacher alerts never bleed into student mode!) and workspace broadcasts (`workspaces/{wsId}/notifications`).
   - Also synthesizes live unread counts for **pending class join requests** (for instructors) and **approaching `< 48h` task deadlines** (for students).
2. **Telegram Bot Alerts (`telegramService.ts` & `/api/telegram/*.ts`)**:
   - In `Settings → Telegram Alerts`, users click **Connect Telegram Bot**, which opens `https://t.me/{BOT_USERNAME}?start={uid}`.
   - **Dual Sync Architecture**:
     - *Production Webhook (`/api/telegram/webhook`)*: Verifies `x-telegram-bot-api-secret-token` (`TELEGRAM_WEBHOOK_SECRET`), uses `firebase-admin` (if `FIREBASE_SERVICE_ACCOUNT_KEY` is provided) to link `telegramChatId` automatically, and answers live commands: **`/start`**, **`/help`**, **`/status`**, **`/deadlines`**, and **`/settings`**.
     - *Local/Fallback Polling (`/api/telegram/check-link`)*: Lets developers test Telegram linking locally without exposing a public webhook URL.
   - Supports **Send Test Message**, toggles for proposals/votes/deadlines, and prefixes messages with **`[Instructor]`** or **`[Student]`**.
3. **AfroMessage SMS Alerts (`smsService.ts` & `server.ts`)**:
   - Formats Ethiopian phone numbers (`09...` / `07...` automatically normalized to `+2519...` / `+2517...`) or standard E.164 international numbers.
   - Sanitizes text with `toGsmSafeText` to **160-character pure ASCII GSM-7** so messages never split unexpectedly across multiple SMS segments.
   - Supports `SMS_PROVIDER=mock` (safe local simulation logging) or `SMS_PROVIDER=afromessage` (live AfroMessage REST API).

---

## 7. Complete Firestore Database Schema

All data lives in the named Enterprise Firestore database: `ai-studio-e992f90e-100c-4af9-9a52-44eb572c1d2c` (project `gen-lang-client-0086285551`).

```text
Firestore Root
├── users/{uid}                         # User profile, role, activeRoleMode, avatarUrl, bio, telegramChatId, phoneNumber
│   ├── gradingEngines/{engineId}       # Instructor's saved custom Grading Engines (Custom A, B, ...)
│   ├── notifications/{notifId}         # Personal role-scoped notifications (targetMode: student|instructor)
│   ├── classEnrollments/{classId}      # Fast lookup of classes user teaches or joined
│   └── classJoinRequests/{classId}     # Mirror of student's pending/approved/rejected requests
│
├── publicProfiles/{uid}                # Safe public subset (displayName, avatarUrl, role, teacher bio) — zero private PII
├── teacherInviteCodes/{code}           # Instructor signup/upgrade invite codes
├── classCodes/{code}                   # Unique uppercase class code -> { classId, instructorId, title }
├── teamJoinCodes/{code}                # Unique team code -> { classId, teamId, workspaceId }
├── inviteCodes/{code}                  # Direct workspace invite code -> { workspaceId }
│
├── classes/{classId}                   # Academic class metadata, group bounds, lock flags, optional rosterCsv
│   ├── joinRequests/{studentUid}       # Enrollment requests (pending / approved / rejected, approvedBy)
│   ├── teams/{teamId}                  # Student groups inside the class (memberUids, maxMembers, isLocked, workspaceId)
│   └── tasks/{taskId}                  # Class tasks (title, deadline, maxMarks, questionMode, gradingEngineSnapshot)
│       ├── chunks/{chunkIndex}         # 550,000-char Data URL chunks for shared task attachments (up to 5 MB)
│       ├── questions/{questionId}      # PRIVATE Question Bank (INSTRUCTOR READ/WRITE ONLY)
│       │   └── chunks/{chunkIndex}     # Attachment chunks for that bank question
│       └── assignments/{teamId}        # Team-private assigned question (readable only by that team + instructor)
│           └── chunks/{chunkIndex}     # Attachment chunks for that team's assigned question
│
└── workspaces/{workspaceId}            # Governance workspace (title, classId, teamId, maxMarks, quorumRule, gradingWeights, equityCurve)
    ├── members/{uid}                   # Member stats, teamRole (instructor|lead|member), instructorFinalMark & feedback
    ├── proposals/{proposalId}          # Student drafts/changes (INSTRUCTOR BLOCKED; peer readable only)
    │   ├── votes/{voterUid}            # Immutable peer votes (approve|reject, self-vote blocked)
    │   └── chunks/{chunkIndex}         # 550,000-char chunks for proposal attachments (up to 5 MB)
    ├── elements/{elementId}            # Committed Master Deliverables (readable by team + instructor; AI & marks saved here)
    │   └── chunks/{chunkIndex}         # Attachment chunks copied onto committed deliverable
    ├── auditLogs/{logId}               # Append-only SHA-256 hash-chained events (prevHash -> hash)
    ├── evaluations/{evalId}            # Official overall workspace evaluation authored by instructor
    └── notifications/{notifId}         # Workspace-wide activity alerts
```

---

## 8. Security Model & Access Rules

Security is enforced in `firestore.rules` (validated by `@firebase/eslint-plugin-security-rules`) and documented in `security_spec.md`:

1. **Default Deny & Verified-Email Gate**: Everything is locked down by default (`match /{document=**} { allow read, write: if false; }`). Almost every authenticated operation requires `isVerified()` (`request.auth.token.email_verified == true`).
2. **Zero PII Leakage**: Sensitive fields (`email`, `phoneNumber`, `telegramChatId`, `studentId`) stay inside `/users/{uid}` (strictly owner-only read/write, with global admin exception `ebatesemawr@gmail.com`). Public display names, avatars, and teacher bios live separately in `/publicProfiles/{uid}`.
3. **Strict Teacher Proposal Blindness**:  
   `workspaces/{workspaceId}/proposals` explicitly verifies `!isWorkspaceInstructorRole(workspaceId)` on both `get` and `list`. Instructors physically cannot query pending or rejected student drafts even using direct API requests.
4. **Private Per-Group Question Isolation**:  
   `classes/{classId}/tasks/{taskId}/questions` allows read/write **only** for the class instructor (`isClassOwner`). Students can only read `assignments/{teamId}` if their UID is inside that specific team's `memberUids`.
5. **Anti-Gaming & Field-Level Immutability**:
   - **No Self-Voting**: `votes/{voterUid}` requires `request.auth.uid == voterUid` AND `proposal.proposerId != request.auth.uid`.
   - **Immutable Votes & Audit Logs**: Both `votes` and `auditLogs` set `allow update, delete: if false;`.
   - **Official Marks Protection**: Students can create/update their own `members/{uid}` membership doc, **but cannot touch `instructorFinalMark` or `instructorFeedback`** (`!request.resource.data.diff(resource.data).affectedKeys().hasAny(['instructorFinalMark', 'instructorFeedback'])`). Only the workspace instructor can write official grades.
   - **Proposal Quorum Integrity**: Students cannot forge `approveCount`, `rejectCount`, or skip voting to mark a proposal `committed` without valid voter state checks.
6. **Abuse & Size Caps in Rules**:
   - Chunk indexes are bounded (`0–24` for proposals, `0–29` for tasks), strings and attachment arrays are length-checked, and global admin access is isolated to `isGlobalAdmin()`.
7. **CSV Formula Injection Protection (`server.ts` & `AssessmentView.tsx`)**:
   - All CSV cells beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` are escaped with a leading single quote (`'`) so exported gradebooks never trigger spreadsheet macro execution.

---

## 9. Complete Backend & Serverless API Reference

### Express Routes (`server.ts`, Port `3000`)
| Method & Path | Purpose | Key Inputs / Behavior |
| :--- | :--- | :--- |
| `GET /api/health` | Health check | Returns `{ status: 'ok', service: 'groupware-api', timestamp }` |
| `POST /api/captcha/verify` | Verify Cloudflare Turnstile | `{ token }` → validates against Cloudflare `siteverify` (auto-passes if `TURNSTILE_SECRET_KEY` unset) |
| `POST /api/ai/evaluate` | Gemini deliverable evaluation | `{ elementTitle, elementCategory, elementDescription, elementContent, workspacePrompt }` → calls `gemini-3.5-flash-lite`, returns JSON score & feedback |
| `POST /api/ai/verify-roster` | Match pending students to CSV | `{ rosterCsv, pendingStudents }` → uses Gemini AI (or deterministic email/name fallback) to return verified UIDs |
| `POST /api/assessment/calculate` | Server-side assessment check | `{ members, maxMarks, weights, curve }` → executes same 4-pillar + Largest-Remainder math |
| `POST /api/audit/digest` | Generate SHA-256 chain hash | `{ prevHash, action, actorId, targetType, targetId, weightPoints, summary }` |
| `POST /api/audit/verify` | Verify full ledger integrity | `{ logs }` → recalculates every hash from `GENESIS_HASH` and identifies any tampered block |
| `POST /api/export/csv` | Generate safe CSV download | `{ rows, filename }` → applies `escapeCsvCell` and returns `text/csv` attachment |
| `GET /api/telegram/status` | Check Telegram config | Returns `{ configured, botUsername, webhookMode }` |
| `POST /api/telegram/webhook` | Incoming Telegram updates | Verifies `TELEGRAM_WEBHOOK_SECRET` in production; handles `/start`, `/help`, `/status`, `/deadlines`, `/settings` |
| `POST /api/telegram/check-link` | Poll Telegram bot linking | `{ userId }` → scans recent `getUpdates` for `/start {userId}` |
| `POST /api/telegram/send-test` | Send Telegram test message | `{ chatId, displayName }` |
| `POST /api/telegram/send-event` | Send Telegram alert | `{ chatId, eventType, title, body, roleTag }` |
| `POST /api/telegram/send-deadline-reminders` | Send deadline warnings | `{ reminders: [...] }` |
| `GET /api/sms/status` | Check SMS provider config | `{ configured, provider }` (`mock` or `afromessage`) |
| `POST /api/sms/send` | Send single SMS | `{ to, message }` → E.164/`+251` normalization + 160-char GSM-7 trim |
| `POST /api/sms/notify-group` | Bulk group SMS broadcast | `{ recipients, message }` |

### Standalone Vercel Serverless Functions (`/api/*.ts`)
When deployed to Vercel instead of running `server.ts`, `/api/captcha/verify.ts` and `/api/telegram/{status,webhook,check-link,send-test,send-event,send-deadline-reminders}.ts` mirror the exact Telegram and CAPTCHA endpoints using Node serverless handlers and `firebase-admin` (via `FIREBASE_SERVICE_ACCOUNT_KEY` + `FIREBASE_DATABASE_ID`).

---

## 10. Setup, Environment Variables, Scripts & Deployment

### Environment Variables (`.env.example`)
| Variable | Required? | Where Used | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Recommended | Server | Enables Gemini 3.5 Flash-Lite deliverable grading & AI roster verification |
| `PORT` | Optional (`3000`) | Server | HTTP port for Express + Vite |
| `APP_URL` | Optional | Server / Telegram | Public base URL for deep links inside bot messages |
| `VITE_TURNSTILE_SITE_KEY` | Optional | Client | Public Cloudflare Turnstile widget site key |
| `TURNSTILE_SECRET_KEY` | Optional | Server | Secret key for verifying Turnstile CAPTCHA tokens |
| `TELEGRAM_BOT_TOKEN` | Optional | Server / `/api` | Bot token from `@BotFather` |
| `TELEGRAM_BOT_USERNAME` | Optional | Server / `/api` | Bot handle without `@` (used for `https://t.me/{bot}?start={uid}`) |
| `TELEGRAM_WEBHOOK_SECRET` | Prod Recommended | Server / `/api` | Secret header validating incoming Telegram webhook requests |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Prod Telegram | Vercel `/api` | JSON service account string enabling Telegram webhook commands to read/write Firestore |
| `FIREBASE_DATABASE_ID` | Prod Telegram | Vercel `/api` | Named Firestore database ID (`ai-studio-e992f90e-100c-4af9-9a52-44eb572c1d2c`) |
| `SMS_PROVIDER` | Optional (`mock`) | Server | Set to `afromessage` for real SMS or `mock` for dry-run logs |
| `AFROMESSAGE_API_KEY` | If `afromessage` | Server | AfroMessage Bearer token |
| `AFROMESSAGE_SENDER` | If `afromessage` | Server | Approved AfroMessage sender ID |
| `AFROMESSAGE_IDENTIFIER_ID` | Optional | Server | AfroMessage identifier ID |

### NPM Scripts (`package.json`)
- `npm run dev` — Starts `tsx server.ts` on port `3000` (Express API + live Vite middleware).
- `npm run build` — Runs `vite build` to output production client assets into `dist/`.
- `npm run start` — Runs `NODE_ENV=production tsx server.ts` serving `dist/` and `/api/*`.
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`) **and** ESLint (`eslint .`, including Firestore security rules checks).
- `npm run preview` — Previews the built `dist/` bundle via Vite.

### Deploying Firestore Security Rules Manually
If you update `firestore.rules` and need to push it directly to your Firebase project:
1. Open `firestore.rules` in the repository and copy the entire contents.
2. Open the **Firebase Console** → select the **GROUPWARE** project → **Firestore Database** → **Rules**.
3. Paste to replace everything, and click **Publish**.

---

## 11. Beginner Glossary

| Term | Plain-English Meaning |
| :--- | :--- |
| **Proposal** | A suggested change (Add, Edit, or Delete) submitted by a student—never applied until teammates vote on it. |
| **Quorum** | The minimum number of teammate votes required before a proposal automatically becomes official (e.g., Strict Majority, 2/3, or Unanimous). |
| **Master Deliverable** | The official, peer-approved version of a team's work. This is the *only* version instructors see when grading. |
| **Free-Riding** | Participating far below a fair team share while relying on teammates to finish the project. |
| **Grading Engine** | A saved grading formula combining 4 pillar percentages (`Proposals`, `Weighted Commits`, `Peer Reviews`, `Consistency`) with an Equity Curve. |
| **Equity Curve** | A mathematical curve (`Linear`, `Dampened`, or `Tiered`) deciding how sharply marks differ between high contributors and lower contributors. |
| **Gini Coefficient** | A score from `0.00` (everyone contributed equally) to `1.00` (one person did nearly everything). |
| **Largest-Remainder Rounding** | A fair rounding trick ensuring individual student marks always add up to *exactly* the team's `maxMarks` (no missing `0.1` marks!). |
| **SHA-256 Hash Chain** | A cryptographic fingerprint linking every new action to the previous action's fingerprint—making silent tampering mathematically detectable. |
| **Chunking** | Splitting a large uploaded file (up to `5 MB`) into smaller `550 KB` database slices so it stores cleanly inside Firestore without extra storage buckets. |
| **Dual-Role Mode** | Switching between **Instructor Mode** (teaching workspace) and **Student Mode** (learner portal) inside one account without mixing data. |
| **Firestore Rules** | Server-enforced database security code verifying who is allowed to read, write, or vote—even if someone bypasses the browser UI. |
