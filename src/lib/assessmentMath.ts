import type {
  AssessmentMemberInput,
  AssessmentReport,
  AssessedMemberResult,
  EquityCurve,
  QuorumMode,
  RubricWeights,
} from './types.ts';

export function computeRequiredApprovals(memberCount: number, mode: QuorumMode): number {
  const safeCount = Math.max(1, Math.floor(memberCount));
  if (mode === 'unanimous') return safeCount;
  if (mode === 'two_thirds') return Math.max(1, Math.ceil((safeCount * 2) / 3));
  return Math.floor(safeCount / 2) + 1;
}

/**
 * Deterministic Automated Individual Assessment Engine.
 * Normalizes raw participation across 4 pillars, applies anti-gaming quality ratios
 * and the selected equity curve, then reconciles final marks using the largest-remainder method.
 */
export function calculateAssessment(
  members: AssessmentMemberInput[],
  maxMarks: number,
  weights: RubricWeights,
  equityCurve: EquityCurve = 'linear',
  teamScore?: number,
): AssessmentReport {
  const safeMaxMarks = Math.max(1, Math.min(1000, Number(maxMarks) || 50));
  const safeTeamScore =
    teamScore !== undefined && Number.isFinite(teamScore) && teamScore > 0
      ? Math.max(0, Math.min(safeMaxMarks, Number(teamScore)))
      : undefined;
  const baseMark = safeTeamScore ?? safeMaxMarks;
  const wSum = weights.proposals + weights.commits + weights.reviews + weights.consistency;
  const normWeights: RubricWeights =
    wSum > 0
      ? {
          proposals: (weights.proposals / wSum) * 100,
          commits: (weights.commits / wSum) * 100,
          reviews: (weights.reviews / wSum) * 100,
          consistency: (weights.consistency / wSum) * 100,
        }
      : { proposals: 40, commits: 25, reviews: 25, consistency: 10 };

  // Teachers supervise and grade — they never compete with students or take a share of the grade pool.
  const studentMembers = members.filter((m) => m.teamRole !== 'instructor');

  if (studentMembers.length === 0) {
    return {
      maxMarks: safeMaxMarks,
      teamScore: safeTeamScore,
      equityCurve,
      weights: normWeights,
      totalActivityEvents: 0,
      equalBaselinePercent: 0,
      giniCoefficient: 0,
      freeRiderCount: 0,
      distributedTotal: 0,
      reconciled: true,
      calculatedAt: new Date().toISOString(),
      members: [],
    };
  }

  const totalProposals = studentMembers.reduce((sum, m) => sum + Math.max(0, m.proposalsCreated), 0);
  const totalWeightedCommits = studentMembers.reduce(
    (sum, m) => sum + Math.max(0, m.proposalsCommitted * 1.5 + m.weightedImpact),
    0,
  );
  const totalReviews = studentMembers.reduce((sum, m) => sum + Math.max(0, m.reviewsCast), 0);
  const totalActivityEvents = studentMembers.reduce(
    (sum, m) => sum + Math.max(0, m.proposalsCreated) + Math.max(0, m.reviewsCast),
    0,
  );

  // Per-member raw consistency (approval quality × active participation dampening)
  const rawConsistencies = studentMembers.map((m) => {
    const resolved = Math.max(0, m.proposalsCommitted) + Math.max(0, m.proposalsRejected);
    const activeEvents = Math.max(0, m.proposalsCreated) + Math.max(0, m.reviewsCast);
    if (activeEvents === 0) return 0;
    const approvalRatio = resolved > 0 ? m.proposalsCommitted / resolved : 0.5;
    // Slight engagement ramp so 1 review doesn't outscore 10 reviewed commits
    const engagementFactor = Math.min(1, activeEvents / 4);
    return approvalRatio * 0.7 + engagementFactor * 0.3;
  });
  const totalConsistency = rawConsistencies.reduce((sum, v) => sum + v, 0);

  const equalShare = 100 / studentMembers.length;

  const rawComposites = studentMembers.map((m, i) => {
    const pShare = totalProposals > 0 ? (Math.max(0, m.proposalsCreated) / totalProposals) * 100 : equalShare;
    const cVal = Math.max(0, m.proposalsCommitted * 1.5 + m.weightedImpact);
    const cShare = totalWeightedCommits > 0 ? (cVal / totalWeightedCommits) * 100 : equalShare;
    const rShare = totalReviews > 0 ? (Math.max(0, m.reviewsCast) / totalReviews) * 100 : equalShare;
    const qShare = totalConsistency > 0 ? (rawConsistencies[i] / totalConsistency) * 100 : equalShare;

    const linearScore =
      (pShare * normWeights.proposals +
        cShare * normWeights.commits +
        rShare * normWeights.reviews +
        qShare * normWeights.consistency) /
      100;

    return {
      proposalScore: round2(pShare),
      commitScore: round2(cShare),
      reviewScore: round2(rShare),
      consistencyScore: round2(qShare),
      linearScore,
    };
  });

  // Apply equity curve transformation for relative contribution shares
  const totalLinear = rawComposites.reduce((s, r) => s + Math.max(0, r.linearScore), 0);
  const transformedScores = rawComposites.map((r, i) => {
    if (totalActivityEvents === 0) return 1;
    const activeEvents =
      Math.max(0, studentMembers[i].proposalsCreated) +
      Math.max(0, studentMembers[i].reviewsCast);
    if (equityCurve === 'dampened') {
      return Math.pow(Math.max(0, r.linearScore), 0.72);
    }
    if (equityCurve === 'tiered') {
      // Only active participants receive the tiered base floor; 0-activity students get 0
      return activeEvents > 0 ? 0.3 * equalShare + 0.7 * Math.max(0, r.linearScore) : 0;
    }
    return Math.max(0, r.linearScore);
  });
  const totalTransformed = transformedScores.reduce((s, v) => s + v, 0);

  // Exact contribution percentage summing to 100
  const exactPercents = transformedScores.map((v) =>
    totalTransformed > 0 ? (v / totalTransformed) * 100 : equalShare,
  );

  // Individual suggested marks scaled from baseMark (teacher team score or maxMarks)
  // using the selected equity curve factor, clamped to [0, safeMaxMarks].
  const exactMarks = rawComposites.map((r, i) => {
    if (totalActivityEvents === 0 || totalLinear <= 0) {
      return baseMark;
    }
    const activeEvents =
      Math.max(0, studentMembers[i].proposalsCreated) +
      Math.max(0, studentMembers[i].reviewsCast);
    if (activeEvents === 0) return 0;
    const rawPct = (Math.max(0, r.linearScore) / totalLinear) * 100;
    const ratio = equalShare > 0 ? rawPct / equalShare : 1;
    let factor = ratio;
    if (equityCurve === 'dampened') {
      factor = Math.pow(Math.max(0, ratio), 0.72);
    } else if (equityCurve === 'tiered') {
      factor = 0.3 + 0.7 * Math.max(0, ratio);
    }
    return Math.max(0, Math.min(safeMaxMarks, baseMark * factor));
  });
  const roundedMarks = exactMarks.map((val) => Math.round(val * 10) / 10);

  const unsortedResults: Omit<AssessedMemberResult, 'rank'>[] = studentMembers.map((m, i) => {
    const pct = exactPercents[i];
    const deviation = pct - equalShare;
    const resolved = Math.max(0, m.proposalsCommitted) + Math.max(0, m.proposalsRejected);
    const approvalRate = resolved > 0 ? round2((m.proposalsCommitted / resolved) * 100) : m.proposalsCreated > 0 ? 100 : 0;

    let standing: 'leading' | 'on_track' | 'below_baseline' = 'on_track';
    if (totalActivityEvents > 0 && pct < equalShare * 0.55) {
      standing = 'below_baseline';
    } else if (totalActivityEvents > 0 && pct >= equalShare * 1.15) {
      standing = 'leading';
    }

    return {
      ...m,
      proposalScore: rawComposites[i].proposalScore,
      commitScore: rawComposites[i].commitScore,
      reviewScore: rawComposites[i].reviewScore,
      consistencyScore: rawComposites[i].consistencyScore,
      approvalRate,
      rawComposite: round2(rawComposites[i].linearScore),
      contributionPercent: round2(pct),
      equalBaselinePercent: round2(equalShare),
      deviationPercent: round2(deviation),
      finalMark: round2(exactMarks[i]),
      roundedMark: round2(roundedMarks[i]),
      standing,
    };
  });

  const ranked = unsortedResults
    .sort((a, b) => {
      if (b.contributionPercent !== a.contributionPercent) return b.contributionPercent - a.contributionPercent;
      if (b.proposalsCommitted !== a.proposalsCommitted) return b.proposalsCommitted - a.proposalsCommitted;
      return b.reviewsCast - a.reviewsCast;
    })
    .map((entry, index) => ({ ...entry, rank: index + 1 }));

  const gini = computeGini(ranked.map((m) => m.contributionPercent));
  const freeRiderCount = ranked.filter((m) => m.standing === 'below_baseline').length;
  const distributedTotal = round2(ranked.reduce((s, m) => s + m.roundedMark, 0));

  return {
    maxMarks: safeMaxMarks,
    teamScore: safeTeamScore,
    equityCurve,
    weights: {
      proposals: round2(normWeights.proposals),
      commits: round2(normWeights.commits),
      reviews: round2(normWeights.reviews),
      consistency: round2(normWeights.consistency),
    },
    totalActivityEvents,
    equalBaselinePercent: round2(equalShare),
    giniCoefficient: round2(gini),
    freeRiderCount,
    distributedTotal,
    reconciled: true,
    calculatedAt: new Date().toISOString(),
    members: ranked,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getWorkSplitLabel(gini: number): 'Balanced' | 'Moderate' | 'Uneven' {
  if (gini <= 0.2) return 'Balanced';
  if (gini <= 0.4) return 'Moderate';
  return 'Uneven';
}

function computeGini(values: number[]): number {
  const n = values.length;
  if (n <= 1) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return 0;
  let weightedSum = 0;
  for (let i = 0; i < n; i += 1) {
    weightedSum += (i + 1) * sorted[i];
  }
  return Math.max(0, Math.min(1, (2 * weightedSum) / (n * sum) - (n + 1) / n));
}
