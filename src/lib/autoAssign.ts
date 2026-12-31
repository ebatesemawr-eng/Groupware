export type GroupingMethod = 'random' | 'alphabetical';

export interface AutoAssignTeamInput {
  id: string;
  teamName: string;
  memberIds: string[];
  maxMembers: number | null;
  isLocked: boolean;
}

export interface AutoAssignStudentInput {
  userId: string;
  displayName: string;
  avatarUrl: string;
}

export interface AutoAssignTeamOutput {
  teamId: string;
  teamName: string;
  isNew: boolean;
  maxMembers: number | null;
  addedStudents: AutoAssignStudentInput[];
  finalCount: number;
}

function shuffleStudents(list: AutoAssignStudentInput[]): AutoAssignStudentInput[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sortStudentsAlphabetically(list: AutoAssignStudentInput[]): AutoAssignStudentInput[] {
  return [...list].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }),
  );
}

/**
 * Class Group Formation Algorithm:
 * - Orders unassigned students randomly (Fisher-Yates) or alphabetically (A -> Z).
 * - Optional Pass 1: Fill existing under-sized unlocked groups (< targetSize), smallest first.
 * - Pass 2: Chunk remaining unassigned students into new groups of `targetSize`.
 * - Remainder handling: If leftover students (< targetSize) remain:
 *     - 'spread' (default): adds remaining students (+1 each) into unlocked/new groups, expanding maxMembers if needed.
 *     - 'small_group': puts remaining students into 1 smaller team.
 */
export function computeAutoAssignPlan(input: {
  existingTeams: AutoAssignTeamInput[];
  unassignedStudents: AutoAssignStudentInput[];
  targetSize: number;
  maxSize?: number | null;
  remainderMode: 'spread' | 'small_group';
  groupingMethod?: GroupingMethod;
  fillExistingOpenTeams?: boolean;
}): AutoAssignTeamOutput[] {
  const target = Math.max(2, Math.floor(input.targetSize));
  const cap =
    input.maxSize !== null && input.maxSize !== undefined && Number.isFinite(input.maxSize)
      ? Math.max(target, Math.floor(input.maxSize))
      : null;

  let remaining: AutoAssignStudentInput[];
  if (input.groupingMethod === 'random') {
    remaining = shuffleStudents(input.unassignedStudents);
  } else if (input.groupingMethod === 'alphabetical') {
    remaining = sortStudentsAlphabetically(input.unassignedStudents);
  } else {
    remaining = [...input.unassignedStudents];
  }

  if (remaining.length === 0) return [];

  interface WorkingTeam extends AutoAssignTeamOutput {
    isLocked: boolean;
  }

  const usedNames = new Set(
    input.existingTeams.map((t) => t.teamName.trim().toLowerCase()),
  );

  const nextUniqueTeamName = (startIndex: number): { name: string; nextIdx: number } => {
    let idx = startIndex;
    while (usedNames.has(`team ${idx}`)) {
      idx += 1;
    }
    const name = `Team ${idx}`;
    usedNames.add(name.toLowerCase());
    return { name, nextIdx: idx + 1 };
  };

  // Working copies of existing teams
  const working: WorkingTeam[] = input.existingTeams.map((t) => ({
    teamId: t.id,
    teamName: t.teamName,
    isNew: false,
    isLocked: t.isLocked,
    maxMembers: t.maxMembers,
    addedStudents: [],
    finalCount: t.memberIds.length,
  }));

  // Pass 1: Fill under-sized unlocked groups smallest first (when enabled)
  if (input.fillExistingOpenTeams !== false) {
    const unlockedIndexes = input.existingTeams
      .map((t, idx) => ({ idx, locked: t.isLocked, count: t.memberIds.length }))
      .filter((x) => !x.locked && x.count < target)
      .sort((a, b) => a.count - b.count);

    while (remaining.length > 0 && unlockedIndexes.length > 0) {
      unlockedIndexes.sort((a, b) => working[a.idx].finalCount - working[b.idx].finalCount);
      const smallest = unlockedIndexes[0];
      const team = working[smallest.idx];
      if (team.finalCount >= target || (cap !== null && team.finalCount >= cap)) {
        unlockedIndexes.shift();
        continue;
      }
      const nextStudent = remaining.shift()!;
      team.addedStudents.push(nextStudent);
      team.finalCount += 1;
      if (team.maxMembers !== null && team.maxMembers < team.finalCount) {
        team.maxMembers = team.finalCount;
      }
    }
  }

  // Pass 2: Chunk remaining unassigned students into new groups of `target`
  let nextNum = input.existingTeams.length + 1;
  while (remaining.length >= target) {
    const chunk = remaining.splice(0, target);
    const { name, nextIdx } = nextUniqueTeamName(nextNum);
    nextNum = nextIdx;
    working.push({
      teamId: `new_${nextNum}`,
      teamName: name,
      isNew: true,
      isLocked: false,
      maxMembers: cap,
      addedStudents: chunk,
      finalCount: chunk.length,
    });
  }

  // Pass 3: Handle remaining students (< target)
  if (remaining.length > 0) {
    const eligibleHosts = working.filter((t) => !t.isLocked);
    if (input.remainderMode === 'spread' && eligibleHosts.length > 0) {
      // Distribute remaining students into unlocked/created groups (smallest first)
      const ordered = [...eligibleHosts].sort((a, b) => a.finalCount - b.finalCount);
      let cursor = 0;
      while (remaining.length > 0) {
        const candidate = ordered[cursor % ordered.length];
        const s = remaining.shift()!;
        candidate.addedStudents.push(s);
        candidate.finalCount += 1;
        if (candidate.maxMembers !== null && candidate.maxMembers < candidate.finalCount) {
          candidate.maxMembers = candidate.finalCount;
        }
        cursor += 1;
      }
    } else {
      const { name, nextIdx } = nextUniqueTeamName(nextNum);
      nextNum = nextIdx;
      working.push({
        teamId: `new_${nextNum}`,
        teamName: name,
        isNew: true,
        isLocked: false,
        maxMembers: cap === null ? null : Math.max(cap, remaining.length),
        addedStudents: [...remaining],
        finalCount: remaining.length,
      });
    }
  }

  return working
    .filter((t) => t.addedStudents.length > 0)
    .map(({ isLocked: _locked, ...rest }) => rest);
}
