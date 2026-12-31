import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { generateSafeId } from './crypto.ts';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import type {
  EquityCurve,
  GradingEngine,
  GradingEngineSnapshot,
  QuorumMode,
  RubricWeights,
} from './types.ts';

export const DEFAULT_GRADING_ENGINE: GradingEngine = {
  id: 'default',
  ownerId: 'system',
  name: 'Default',
  description: 'Balanced four-pillar formula with linear merit distribution and strict majority quorum.',
  maxMarks: 50,
  weightProposals: 40,
  weightCommits: 25,
  weightReviews: 25,
  weightConsistency: 10,
  equityCurve: 'linear',
  quorumMode: 'strict_majority',
  freeRiderThreshold: 15,
  isDefault: true,
};

function cleanStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

/**
 * Converts a 0-based index into spreadsheet-style letters:
 * 0 -> A, 1 -> B, ..., 25 -> Z, 26 -> AA, ...
 */
function indexToLetterLabel(index: number): string {
  let n = index;
  let result = '';
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

/**
 * Generates the first unused default custom name ("Custom A", "Custom B", ...).
 */
export function getNextCustomEngineName(existing: Array<{ name: string }>): string {
  const taken = new Set(existing.map((e) => e.name.trim().toLowerCase()));
  for (let i = 0; i < 500; i += 1) {
    const candidate = `Custom ${indexToLetterLabel(i)}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `Custom ${existing.length + 1}`;
}

export function normalizeRubricWeights(weights: RubricWeights): RubricWeights {
  const pRaw = Math.max(0, Number(weights.proposals) || 0);
  const cRaw = Math.max(0, Number(weights.commits) || 0);
  const rRaw = Math.max(0, Number(weights.reviews) || 0);
  const qRaw = Math.max(0, Number(weights.consistency) || 0);
  const total = pRaw + cRaw + rRaw + qRaw;
  if (total <= 0) {
    return { proposals: 40, commits: 25, reviews: 25, consistency: 10 };
  }
  const p = Math.round((pRaw / total) * 100);
  const c = Math.round((cRaw / total) * 100);
  const r = Math.round((rRaw / total) * 100);
  const q = Math.max(0, 100 - p - c - r);
  return { proposals: p, commits: c, reviews: r, consistency: q };
}

export function formatEquityCurveLabel(curve: EquityCurve): string {
  if (curve === 'dampened') return 'Dampened';
  if (curve === 'tiered') return 'Tiered Floor';
  return 'Linear Merit';
}

export function formatQuorumModeLabel(mode: QuorumMode): string {
  if (mode === 'two_thirds') return 'Two-Thirds';
  if (mode === 'unanimous') return 'Unanimous';
  return 'Strict Majority';
}

export function formatEngineWeightLine(engine: Pick<
  GradingEngineSnapshot,
  'weightProposals' | 'weightCommits' | 'weightReviews' | 'weightConsistency'
>): string {
  return `${engine.weightProposals}/${engine.weightCommits}/${engine.weightReviews}/${engine.weightConsistency}`;
}

export function toGradingEngineSnapshot(engine: GradingEngine | GradingEngineSnapshot): GradingEngineSnapshot {
  return {
    id: engine.id,
    name: cleanStr(engine.name || 'Default', 80),
    maxMarks: Math.max(1, Math.min(1000, Math.round(Number(engine.maxMarks) || 50))),
    weightProposals: Math.max(0, Math.min(100, Math.round(Number(engine.weightProposals) || 0))),
    weightCommits: Math.max(0, Math.min(100, Math.round(Number(engine.weightCommits) || 0))),
    weightReviews: Math.max(0, Math.min(100, Math.round(Number(engine.weightReviews) || 0))),
    weightConsistency: Math.max(0, Math.min(100, Math.round(Number(engine.weightConsistency) || 0))),
    equityCurve: engine.equityCurve,
    quorumMode: engine.quorumMode,
    freeRiderThreshold: Math.max(5, Math.min(35, Math.round(Number(engine.freeRiderThreshold) || 15))),
  };
}

export function subscribeGradingEngines(
  ownerUid: string,
  onChange: (engines: GradingEngine[]) => void,
): () => void {
  if (!ownerUid) {
    onChange([]);
    return () => undefined;
  }
  const colPath = `users/${ownerUid}/gradingEngines`;
  const q = query(collection(db, colPath), orderBy('createdAt', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as GradingEngine));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, colPath);
    },
  );
}

export interface SaveGradingEngineInput {
  ownerUid: string;
  name?: string;
  description?: string;
  maxMarks: number;
  weights: RubricWeights;
  equityCurve: EquityCurve;
  quorumMode: QuorumMode;
  freeRiderThreshold: number;
}

export async function createGradingEngine(
  input: SaveGradingEngineInput,
  existingEngines: Array<{ name: string }>,
): Promise<GradingEngine> {
  const engineId = generateSafeId('eng');
  const norm = normalizeRubricWeights(input.weights);
  const resolvedName = cleanStr(input.name || '', 80) || getNextCustomEngineName(existingEngines);
  const cleanDescription = cleanStr(input.description || '', 300);
  const safeMaxMarks = Math.max(1, Math.min(1000, Math.round(Number(input.maxMarks) || 50)));
  const safeThreshold = Math.max(5, Math.min(35, Math.round(Number(input.freeRiderThreshold) || 15)));

  const docPath = `users/${input.ownerUid}/gradingEngines/${engineId}`;
  const data = {
    id: engineId,
    ownerId: input.ownerUid,
    name: resolvedName,
    description: cleanDescription,
    maxMarks: safeMaxMarks,
    weightProposals: norm.proposals,
    weightCommits: norm.commits,
    weightReviews: norm.reviews,
    weightConsistency: norm.consistency,
    equityCurve: input.equityCurve,
    quorumMode: input.quorumMode,
    freeRiderThreshold: safeThreshold,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, docPath), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  return data as unknown as GradingEngine;
}

export async function updateGradingEngine(
  engineId: string,
  input: SaveGradingEngineInput,
  fallbackName: string,
): Promise<void> {
  const norm = normalizeRubricWeights(input.weights);
  const resolvedName = cleanStr(input.name || '', 80) || cleanStr(fallbackName, 80) || 'Custom A';
  const cleanDescription = cleanStr(input.description || '', 300);
  const safeMaxMarks = Math.max(1, Math.min(1000, Math.round(Number(input.maxMarks) || 50)));
  const safeThreshold = Math.max(5, Math.min(35, Math.round(Number(input.freeRiderThreshold) || 15)));

  const docPath = `users/${input.ownerUid}/gradingEngines/${engineId}`;
  try {
    await updateDoc(doc(db, docPath), {
      name: resolvedName,
      description: cleanDescription,
      maxMarks: safeMaxMarks,
      weightProposals: norm.proposals,
      weightCommits: norm.commits,
      weightReviews: norm.reviews,
      weightConsistency: norm.consistency,
      equityCurve: input.equityCurve,
      quorumMode: input.quorumMode,
      freeRiderThreshold: safeThreshold,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteGradingEngine(ownerUid: string, engineId: string): Promise<void> {
  const docPath = `users/${ownerUid}/gradingEngines/${engineId}`;
  try {
    await deleteDoc(doc(db, docPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function updateClassTaskGradingEngine(input: {
  classId: string;
  taskId: string;
  engine: GradingEngine | null;
}): Promise<void> {
  const taskPath = `classes/${input.classId}/tasks/${input.taskId}`;
  const engine = input.engine;
  const payload =
    !engine || engine.id === 'default'
      ? {
          gradingEngineId: 'default',
          gradingEngineName: DEFAULT_GRADING_ENGINE.name,
          gradingEngineSnapshot: toGradingEngineSnapshot(DEFAULT_GRADING_ENGINE),
          updatedAt: serverTimestamp(),
        }
      : {
          gradingEngineId: engine.id,
          gradingEngineName: cleanStr(engine.name, 80),
          gradingEngineSnapshot: toGradingEngineSnapshot(engine),
          updatedAt: serverTimestamp(),
        };

  try {
    await updateDoc(doc(db, taskPath), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, taskPath);
  }
}
