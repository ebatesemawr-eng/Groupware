# Task Umbrella & Private Per-Group Questions Design

**Date:** 2026-12-31  
**Area:** Instructor Task Creation, Question Bank, Private Per-Group Assignments, Deadline Picker, and Task View Structure  
**Status:** Draft awaiting approval

---

## 1. Intent & Why

Today, a class task is a single flat title + description shared by every student. Instructors want a two-layer structure:

1. **Task umbrella** (e.g., *Final Project* or *Web Fundamentals*): title, general instructions, max marks, due date/time, and group layout settings.
2. **Actual question assignment** underneath it: either **one shared question for all groups** or **different questions assigned to individual groups** (manually or randomly), with **real server-side privacy** so groups can never see another group's assigned question.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Separate the **task umbrella** from the **actual question(s)**.
- Support two question modes per task:
  - `shared`: one question (text and/or uploaded file) visible to all enrolled students.
  - `per_group`: an instructor-only Question Bank where each group receives its own private assigned question.
- Enforce **real privacy in Firestore rules**: students can read only their own team's assigned question, and cannot read the unassigned Question Bank or other teams' assignments.
- Support writing question text, attaching a file (reusing the existing 5 MB chunked Firestore attachment pattern), or both.
- Provide **Random Assign** with a live preview, re-shuffle, and **balanced round-robin repetition** when there are fewer questions than groups.
- Allow **full editing after posting**: edit task info & deadline, edit questions (with option to sync changes to already-assigned groups), swap a single group's question, delete a question safely, and edit/delete tasks with confirmation.
- Replace the plain `<input type="date">` for task deadlines with a **smart calendar + editable time picker** defaulting to **11:59 PM (`23:59`)** (local end-of-day / midnight cutoff) while remaining backward-compatible with existing `YYYY-MM-DD` due dates.
- Notify affected students automatically when a task's **deadline changes**, **shared question changes**, or **their group's assigned question is assigned, swapped, or edited** (without notifying unaffected groups).
- Include the agreed cleanup items from the codebase audit:
  1. Edit Task + Delete Confirmation.
  2. Stop silently overwriting class-level rules when posting a task with `Use first group layout` (and lock/hide min/max inputs when `first_layout` is active).
  3. Empty-state `Add Task` button inside the Tasks tab.
  4. Extract the Tasks UI out of `ClassesView.tsx` into focused component(s).
  5. Tighter validation: inline task title min-length (`>= 2` chars) and server-side `maxGroupSize >= minGroupSize` in `firestore.rules`.
  6. Task status clarity & student parity: due-date countdown/overdue badge, `"X / Y groups assigned"` count for instructors, and matching task/question status on the student overview in `App.tsx`.

### Non-Goals
- Separate per-task team rosters (we continue using the class's existing `classes/{classId}/teams` collection).
- Linking workspace deliverables/submissions directly to a `taskId`.
- Task sorting/filtering (upcoming vs. past) — can be added later.

### Anti-Goals
- **Never** hide other groups' questions only in the UI while storing them in a class-readable document.
- **Never** introduce Firebase Storage or a new backend dependency when the app already has a working 5 MB chunked Firestore attachment helper.
- **Never** silently overwrite class-level group-formation rules when the instructor is reusing the first layout.

---

## 3. Approaches Considered

### Approach 1 — Private Subcollections Under Each Task *(Selected)*
- `classes/{classId}/tasks/{taskId}` stays the class-wide umbrella (adds `questionMode: 'shared' | 'per_group'`, optional `sharedQuestionTitle`, `sharedQuestionBody`, and optional `sharedAttachment` metadata).
- `classes/{classId}/tasks/{taskId}/questions/{questionId}` stores the instructor's **Question Bank** (instructor/admin read & write **only**).
- `classes/{classId}/tasks/{taskId}/assignments/{teamId}` stores **each group's assigned question snapshot** (copied text + attachment metadata/chunks or chunk references scoped to that team) — readable **only** by members of that `teamId` and the class instructor/admin; writable only by the class instructor/admin.
- **Trade-off:** Adds two subcollections and corresponding `firestore.rules` helpers, but keeps all task data together, enforces real privacy server-side, makes editing/shuffling effortless, and works whether tasks are created before or after teams exist.

### Approach 2 — Push Assigned Questions Into Each Team's Workspace *(Rejected)*
- Stores each group's question under `workspaces/{workspaceId}`.
- **Trade-off:** Reuses `isWorkspaceMember` rules, but scatters a single task across many workspaces, making bulk edits, re-shuffling, and instructor overview slower and harder to keep in sync.

### Approach 3 — Single Task Doc With UI-Only Hiding *(Rejected)*
- Stores all per-group questions inside `tasks/{taskId}` and filters in React.
- **Trade-off:** Violates the core privacy requirement because any class member can read the full document from Firestore/network dev tools.

---

## 4. Data Model & Firestore Rules

### 4.1 `classes/{classId}/tasks/{taskId}` (Umbrella)
Existing required fields remain unchanged for backward compatibility:
- `id`, `classId`, `title`, `description`, `maxMarks`, `dueDate`, `createdBy`, `createdAt`
- Optional existing fields: `groupLayout`, `minGroupSize`, `maxGroupSize`, `allowStudentCreateGroup`
- New optional fields:
  - `questionMode?: 'shared' | 'per_group'` (defaults to `'shared'` for legacy tasks)
  - `sharedQuestion?: TaskQuestionPayload` (used when `questionMode === 'shared'`; contains `title`, `body`, optional `attachmentMeta`)
  - `updatedAt?: Timestamp`
- Rule update in `isValidClassTask`:
  - Allow the new optional keys.
  - Enforce `maxGroupSize >= minGroupSize` when both are present.
  - `dueDate` stays a string (<= 40 chars) supporting both legacy `YYYY-MM-DD` and ISO-like local datetime `YYYY-MM-DDTHH:mm` (parsed cleanly by `parseDeadlineEndMs`).

### 4.2 `classes/{classId}/tasks/{taskId}/questions/{questionId}` (Question Bank)
- **Access:** `allow read, write`: class owner (`isClassOwner(classId)`) or `isAdmin()` only. No student access.
- **Fields:**
  - `id`, `taskId`, `classId`, `title` (<= 140 chars), `body` (<= 4000 chars)
  - Optional `attachment?: { fileName, mimeType, sizeBytes, dataUrl?, isChunked?, chunkCount? }` (max 5 MB, same pattern as `ProposalAttachment`, chunks stored in `.../questions/{questionId}/chunks/{chunkId}`).
  - `createdBy`, `createdAt`, `updatedAt`

### 4.3 `classes/{classId}/tasks/{taskId}/assignments/{teamId}` (Private Per-Group Assignment)
- **Access:**
  - `allow get, list`: `isClassOwner(classId) || isAdmin() || isTeamMember(classId, teamId)` (where `isTeamMember` checks `exists(/databases/.../classes/{classId}/teams/{teamId}/members/{request.auth.uid})`).
  - `allow create, update, delete`: `isClassOwner(classId) || isAdmin()` only.
- **Fields:**
  - `teamId`, `teamName`, `taskId`, `classId`, `questionId` (source bank ID, for syncing edits & checking usage before delete)
  - Snapshot of assigned question: `title`, `body`, optional `attachment` (copied metadata; if chunked, chunks are written to `.../assignments/{teamId}/chunks/{chunkId}` so students never need read access to the instructor-only `questions` subcollection!).
  - `assignedBy`, `assignedMode: 'manual' | 'random'`, `assignedAt`, `updatedAt`
- **Privacy note:** Students **never** query the whole `assignments` collection — they fetch only the single doc `assignments/{myTeamId}`.

### 4.4 Shared Question Attachment Chunks
- When `questionMode === 'shared'` and a file is uploaded, chunks live under `classes/{classId}/tasks/{taskId}/chunks/{chunkId}` readable by `isClassMember(classId)` and writable by `isClassOwner(classId) || isAdmin()`.

---

## 5. UI & Interaction Flow

### 5.1 Extracted Components (Keeping `ClassesView.tsx` Clean)
- `src/components/tasks/ClassTasksSection.tsx` — Tasks tab list, empty state with `Add Task` CTA, countdown/overdue badges, `"X / Y groups assigned"` badge (instructor), and student's own assigned question preview.
- `src/components/tasks/TaskFormModal.tsx` — Create & Edit task umbrella modal:
  - Title (inline min-length hint >= 2 chars), Instructions, Max Marks.
  - **Smart Deadline Picker**: calendar date popup + editable time input defaulting to **`23:59`** (11:59 PM, equivalent to 6:00 local midnight), plus quick presets (*Tonight 11:59 PM*, *Tomorrow*, *Next Week*, *Clear*).
  - **Group Creation & Layout**:
    - When `Use first group layout` is selected, hide/lock min/max inputs and **do not** overwrite class-level rules on save.
    - When `Create new groups` is selected, show min/max inputs and optional *Open group builder after posting*.
  - **Question Mode toggle**: `One question for all groups` vs `Assign questions per group`.
- `src/components/tasks/TaskDetailModal.tsx` (full-height drawer on mobile, large dialog on desktop) — 3 clean sections/tabs for instructors:
  1. **Overview & Deadline** — view/edit task umbrella, deadline, marks, and delete with confirmation.
  2. **Question Bank** — add, edit, or delete questions (write text, upload/replace/remove file up to 5 MB). Editing an assigned question shows a checked-by-default toggle: *"Update groups already assigned this question."* Deleting an assigned question warns which group(s) use it and offers to unassign them.
  3. **Group Assignments** — shows every class team with a dropdown to manually assign or swap its question anytime, plus **Random Assign** (shuffle all groups OR only unassigned groups) with a live preview before saving. Uses balanced round-robin after shuffling when fewer questions exist than groups.
- **Student View:**
  - In `ClassTasksSection` (inside `ClassesView`), each task card shows the umbrella info + countdown badge + group rule + **only** the student's own question (either the shared question or their private `assignments/{myTeamId}` doc) with download/view button for any attached file.
  - If the student has no team yet or their team hasn't been assigned a question yet, show a clear calm status message (*"Waiting for your instructor to assign a question to your group."*).
  - In `App.tsx` overview `Class Tasks` list, display matching group-size/mode badges and countdown badge (keeping overview lightweight).

---

## 6. Calls Made as Defaults (Check While Reading)
- **Default deadline time:** `23:59` (11:59 PM end-of-day, matching 6:00 local midnight in 12-hour clock) so a deadline stays open through the entire selected day.
- **Deadline storage format:** `YYYY-MM-DDTHH:mm` (local time) for new/edited deadlines; `parseDeadlineEndMs` already supports both this and legacy `YYYY-MM-DD` strings.
- **Random Assign when fewer questions than groups:** Shuffles the question bank and deals evenly (round-robin) so every group gets a question and no question is disproportionately repeated.
- **Editing an assigned question:** Defaults to syncing the updated text/attachment to all groups already assigned that `questionId` (instructor can uncheck if they only want future assignments updated).
- **Attachment limit:** Reuses the existing `5 MB` cap and chunked Firestore helper (`CHUNK_CHAR_SIZE = 550000`) from `groupwareService.ts`.
- **Notifications on change:** Students only receive notifications for changes that affect them (using `users/{uid}/notifications` with `targetMode: 'student'`):
  - **Deadline changed:** notify all enrolled students in the class (*"Deadline updated for '[Task Title]' → [new date/time]."*).
  - **Shared question changed:** notify all enrolled students in the class (*"The question for '[Task Title]' was updated."*).
  - **Per-group question assigned / swapped / re-shuffled:** notify **only** the members of the affected team(s) (*"Your group was assigned a question for '[Task Title]'."* or *"Your group's question for '[Task Title]' was changed."*).
  - **Assigned question edited & synced:** notify **only** the members of team(s) currently assigned that question (*"Your group's question for '[Task Title]' was updated."*).
  - Notification messages intentionally reference the task title and change type without dumping the full question prompt, preserving privacy on lock screens and notification lists.

---

## 7. Verification Plan
- `firestore.rules` syntax/logic verification (ensuring students cannot read `questions` bank or another team's `assignments/{otherTeamId}`).
- Unit test / check for balanced random assignment logic (equal distribution when `questions.length < teams.length`, no duplicates when `questions.length >= teams.length`).
- `npm run lint` and `npm run build` pass with zero type/build errors.
- Manual end-to-end check: create task umbrella with smart calendar default `23:59` -> create Question Bank items (text + file) -> preview & save Random Assign -> swap one group manually -> edit a question and confirm sync -> verify student only sees their own group's question -> verify deadline/question-change notifications fire only to affected students -> verify edit/delete task with confirmation.
