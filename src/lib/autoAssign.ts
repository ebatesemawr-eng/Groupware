export interface AutoAssignTeamInput {
  id: string;
  teamName: string;
  memberIds: string[];
  maxMembers: number;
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
  maxMembers: number;
  addedStudents: AutoAssignStudentInput[];
  finalCount: number;
}

/**
 * 2-Pass Auto-Assign Algorithm for leftover students in a class:
 * Pass 1: Fill existing under-sized unlocked groups (< targetSize), smallest first.
 * Pass 2: Chunk remaining unassigned students into new groups of targetSize,
 *         handling remainders via 'spread' (+1 seat to full groups) or 'small_group'.
 */
export function computeAutoAssignPlan(input: {
  existingTeams: AutoAssignTeamInput[];
  unassignedStudents: AutoAssignStudentInput[];
  targetSize: number;
  maxSize: number;
  remainderMode: 'spread' | 'small_group';
}): AutoAssignTeamOutput[] {
  const target = Math.max(2, Math.floor(input.targetSize));
  const cap = Math.max(target, Math.floor(input.maxSize));
  const remaining = [...input.unassignedStudents];
  if (remaining.length === 0) return [];

  // Working copies of existing teams
  const working: AutoAssignTeamOutput[] = input.existingTeams.map((t) => ({
    teamId: t.id,
    teamName: t.teamName,
    isNew: false,
    maxMembers: t.maxMembers,
    addedStudents: [],
    finalCount: t.memberIds.length,
  }));

  const unlockedIndexes = input.existingTeams
    .map((t, idx) => ({ idx, locked: t.isLocked, count: t.memberIds.length }))
    .filter((x) => !x.locked && x.count < target)
    .sort((a, b) => a.count - b.count);

  // Pass 1: Fill under-sized unlocked groups smallest first
  while (remaining.length > 0 && unlockedIndexes.length > 0) {
    unlockedIndexes.sort((a, b) => working[a.idx].finalCount - working[b.idx].finalCount);
    const smallest = unlockedIndexes[0];
    const team = working[smallest.idx];
    if (team.finalCount >= target || team.finalCount >= cap) {
      unlockedIndexes.shift();
      continue;
    }
    const nextStudent = remaining.shift()!;
    team.addedStudents.push(nextStudent);
    team.finalCount += 1;
    if (team.maxMembers < team.finalCount) team.maxMembers = team.finalCount;
  }

  // Pass 2: Chunk remaining unassigned students into new groups of targetSize
  let nextNum = input.existingTeams.length + 1;
  while (remaining.length >= target) {
    const chunk = remaining.splice(0, target);
    working.push({
      teamId: `new_${nextNum}`,
      teamName: `Team ${nextNum}`,
      isNew: true,
      maxMembers: cap,
      addedStudents: chunk,
      finalCount: chunk.length,
    });
    nextNum += 1;
  }

  // Handle remainder students
  if (remaining.length > 0) {
    if (input.remainderMode === 'spread' && working.length > 0) {
      // Distribute +1 seat across existing groups with smallest finalCount first
      let cursor = 0;
      const ordered = [...working].sort((a, b) => a.finalCount - b.finalCount);
      while (remaining.length > 0) {
        const candidate = ordered[cursor % ordered.length];
        const s = remaining.shift()!;
        candidate.addedStudents.push(s);
        candidate.finalCount += 1;
        if (candidate.maxMembers < candidate.finalCount) {
          candidate.maxMembers = candidate.finalCount;
        }
        cursor += 1;
      }
    } else {
      working.push({
        teamId: `new_${nextNum}`,
        teamName: `Team ${nextNum}`,
        isNew: true,
        maxMembers: cap,
        addedStudents: [...remaining],
        finalCount: remaining.length,
      });
    }
  }

  return working.filter((t) => t.addedStudents.length > 0);
}
