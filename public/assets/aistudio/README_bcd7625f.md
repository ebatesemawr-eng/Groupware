# GROUPWARE: The Remote Collaboration, Accountability & Automated Assessment Engine
**Department of Information Technology — Ambo University**  
*Web Development Challenge Project*  
**Prepared by:** Firaol Kapita Daba (Instructor, Trainer, Full-Stack Web Developer)  
**Target Audience:** Undergraduate Information Technology Students  

---

## 1. Executive Summary & Competitive Mandate

In academic and professional remote group work, the **"free-rider problem"** frequently undermines fair grading: hardworking students carry the burden of research and coding while inactive peers receive the same blanket grade. Traditional cloud collaborative tools fail to address this because they either permit open-ended overwrites or conceal contributions within complex, unparsed logs.

**GROUPWARE** is an autonomous governance and assessment auditor that converts remote group work into a transparent, self-governing ecosystem. It eliminates guesswork through two foundational pillars:
1. **The Propose-Approve-Commit Workflow:** Eliminates unilateral master database edits by enforcing democratic majority peer review before any modification or deliverable is committed to master.
2. **The Automated Individual Assessment Engine:** Translates raw database participation logs into a dynamic percentage rank, automatically computing individual student marks based on instructor-defined task weights and assignment maximum scores.

---

## 2. Core Behavioral Modules & Architecture

### A. The Propose-Approve-Commit Workflow
- **Unilateral Edit Restriction:** Students cannot directly mutate master tasks, deliverable content, or project milestones.
- **Pending Changesets:** Any modification is flagged as a `pending` proposal capturing previous and proposed states.
- **Democratic Majority Quorum:** Changes are permanently committed to the master database only when a strict majority of eligible peers approve:
  $$\text{Quorum Threshold} = \left\lfloor \frac{\text{Eligible Active Peers}}{2} \right\rfloor + 1$$
- **Side-by-Side Visual Diff Viewer:** Built-in Myers-inspired difference engine displaying green additions and red deletions before peer votes are cast.
- **Atomic Consensus Trigger:** The decisive approval vote triggers an atomic database transaction (`SELECT ... FOR UPDATE` + PDO transaction) that commits the changeset into master and rewards the author.

### B. Contribution & Participation Tracker
- **Digital Audit Trail:** Quietly and securely records every valid action:
  - Proposals created
  - Modifications approved and committed to master
  - Peer reviews and constructive votes cast
  - Task deliverable completion
- **SHA-256 Tamper-Evident Hash Chaining:** Every log entry is cryptographically linked to the previous record's hash signature:
  $$H_n = \text{SHA-256}(H_{n-1} \parallel \text{user\_id} \parallel \text{action\_type} \parallel \text{points} \parallel \text{timestamp})$$
  Any manual alteration in MySQL immediately triggers an integrity violation alert.

### C. Automated Individual Assessment Engine
- **Dynamic Percentage Share:** Computes individual contribution relative to total group activity:
  $$\text{ContributionShare}(u) = \frac{\text{RawPoints}(u)}{\sum_{k} \text{RawPoints}(k)} \times 100\%$$
- **Variable Maximum Score Distribution:** Instructors set the assignment maximum weight (e.g., 50 marks). The backend automatically distributes marks:
  $$\text{FinalMark}(u) = \frac{\text{ContributionShare}(u)}{100} \times \text{MaxScore}$$
  *(e.g., 40% participation yields 20 marks on a 50-mark scale, 20% yields 10 marks)*.
- **Free-Rider Early Warning Flag:** Students falling below the instructor-configured threshold (default 15%) are flagged in high-contrast red with diagnostic alerts.
- **Custom Weighting Sliders:** Instructors can tune coefficients on the fly:
  - $W_{\text{prop}}$: Proposal creation weight (default 25)
  - $W_{\text{commit}}$: Proposal committed to master (default 35)
  - $W_{\text{review}}$: Peer review / vote cast (default 30)
  - $W_{\text{task}}$: Task completed (default 10)

### D. The Live Team Portal & Asynchronous Controller
- **Responsive Dashboard:** Real-time leaderboard ranking students by effort, share, and final mark.
- **Lightweight Native HTML5 Canvas Charts:** Donut contribution breakdown and effort comparison bars with zero CDN or third-party dependencies.
- **Asynchronous Sync Loop:** Vanilla JavaScript Fetch API quietly syncs states every 4 seconds without disruptive page reloads.

### E. Multi-Tiered Evaluation Rubric (Challenge Specific)
Reflecting Page 2 of the competition specifications:
- **Panel I (40 Marks):** Course Instructor Evaluation (Code & Functionality assessment)
- **Panel II (30 Marks):** Invited Department Staff Marks (Peer academic & technical review)
- **Panel III (30 Marks):** Invited Dean Marks (Institutional review & executive presentation)
- **Official Print / PDF Report:** One-click academic transcript conforming to Ambo University Department of IT standards (`report.php`).

---

## 3. Technology Stack Compliance

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Backend Core** | PHP 8.0+ | Session cookies, mathematical grade logic, state machine evaluation |
| **Database Server** | MySQL / MariaDB (XAMPP) | Normalized relational schema (3NF), foreign keys, transactions |
| **UI/UX Design** | HTML5 & CSS3 | Responsive glassmorphism cards, Emil Kowalski fluid motion, dark/light theme |
| **Frontend Controller**| Vanilla JavaScript (ES6+) | Asynchronous Fetch API, visual diff engine, HTML5 Canvas charts |

---

## 4. Database Schema (Normalized Relational Tables)

1. `users` — Student, Instructor, Staff, and Dean profiles
2. `teams` — Project workspaces, course metadata, and assignment weights
3. `team_members` — Team membership, active status, roles (Lead, Member)
4. `tasks` — Master deliverables committed through consensus
5. `changesets` — Pending proposals awaiting democratic peer review
6. `changeset_votes` — Quorum review votes with constructive feedback
7. `contribution_audit_logs` — Tamper-evident SHA-256 chained audit entries
8. `evaluations` — Multi-tiered 3-panel rubric scores and evaluator remarks
9. `notifications` — Asynchronous alerts for review requests

---

## 5. Instant Setup & Running on XAMPP

### Option A: Via XAMPP Apache (Port 80)
1. Ensure Apache and MySQL are running in XAMPP.
2. Link the project to `C:\xampp\htdocs\groupware` (already linked via Windows junction).
3. Open your browser and navigate to:
   ```
   http://localhost/groupware/
   ```
4. The database `groupware_db` and sample data are automatically initialized on first visit!

### Option B: Via PHP Built-in Server
If running standalone:
```bash
cd "c:\Users\hp\Desktop\Goupware"
"C:\xampp\php\php.exe" -S localhost:8000
```
Then navigate to: `http://localhost:8000/`

---

## 6. Demo Persona Walkthrough Guide

Use the **Quick Persona Switcher** at the top of the application to test all aspects of the system:

1. **Abebe Bikila (Lead Student):**
   - Star contributor, created database architecture deliverable.
   - Has already voted on Proposal #2.
2. **Chaltu Tolosa (QA Auditor Student):**
   - Author of Proposal #2 (State Machine promotion).
   - Author cannot vote on their own proposal (anti-gaming rule active).
3. **Dawit Kebede (Frontend Specialist Student):**
   - Click Dawit, go to **Pending Proposals**, and vote **Approve** on Proposal #2.
   - **Watch the magic happen:** Quorum threshold is reached (2/2 votes), the proposal is instantly committed to the master database, task #2 is promoted, Dawit earns review points, and the leaderboard dynamically updates!
4. **Bilen Haile (Free-Rider Student):**
   - Inactive student with only 8.2% contribution (< 15% threshold).
   - Displayed with a red **"Free-Rider Warning"** badge and minimal mark allocation.
5. **Firaol Kapita Daba (Course Instructor):**
   - Access the **Algorithmic Weights** tab.
   - Adjust the assignment max score from 50 to 100 or move the weight sliders.
   - Watch the scores dynamically recalculate in real-time across the team!
6. **Dr. Kumera Tolesa & Dean Eshetu Mengesha (Panel Evaluators):**
   - Access the **Multi-Tiered Rubric** tab.
   - Review the team's code, review history, and submit panel evaluation marks.
   - Click **Official Assessment Report** (`report.php`) to generate a printable PDF for department records.

---

## 7. Anti-Gaming & Security Safeguards

- **Author Self-Voting Ban:** Proposers are programmatically prevented from voting on their own submissions.
- **One Vote per Peer:** Enforced via composite unique constraints `UNIQUE KEY (changeset_id, user_id)`.
- **Race Condition Prevention:** Database writes employ `SELECT ... FOR UPDATE` row locks inside PDO transactions.
- **SQL Injection Defense:** 100% prepared statements across all PDO queries.
- **Cryptographic Audit Verifiability:** An interactive **"Verify Cryptographic Integrity"** button audits the SHA-256 chain in real time.
