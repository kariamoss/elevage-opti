import { captureKey } from '../store/useBreedingStore';
import { CaptureSession, CaptureSuggestion } from '../types/breeding';
import { stabilizeOrderByKey } from './stabilizeOrder';

/**
 * Merges a frozen capture session's targets with live planner suggestions.
 * Once a target's remaining need reaches 0, it drops out of `liveSuggestions`,
 * so its remaining long-term count and proportion must fall back to 0 rather
 * than reverting to the initial session snapshot.
 */
export function mergeCaptureSessionSuggestions(
  liveSuggestions: CaptureSuggestion[],
  captureSession: CaptureSession | null
): CaptureSuggestion[] {
  if (!captureSession) return liveSuggestions;

  const liveByKey = new Map(
    liveSuggestions.map((c) => [captureKey(c.nodeId, c.sex), c])
  );
  const merged: CaptureSuggestion[] = [];

  for (const key of captureSession.order) {
    const st = captureSession.targets[key];
    if (!st) continue;
    const live = liveByKey.get(key);
    merged.push({
      nodeId: st.nodeId,
      sex: st.sex,
      urgency: st.urgency,
      immediateCount: Math.max(0, st.target - st.done),
      urgentCount: live?.urgentCount,
      relayCount: live?.relayCount,
      recommendedCount: live?.recommendedCount ?? 0,
      priorityScore: live?.priorityScore ?? 0,
      impactLabel: st.impactLabel,
      proportionPercent: live?.proportionPercent ?? 0,
      reason: st.reason,
    });
  }

  for (const cap of liveSuggestions) {
    const key = captureKey(cap.nodeId, cap.sex);
    if (captureSession.targets[key]) continue;
    merged.push({
      ...cap,
      urgency: 'longterm',
      immediateCount: 0,
      impactLabel: 'Branches G2+ à terme',
      reason: 'Alimente les branches G2+ à terme',
    });
  }

  return merged;
}

/**
 * Preserves the visible order of G1 capture suggestions across clicks on
 * "+1 Enclos" / "+1 Féconde" so cards never jump under the cursor.
 */
export function stabilizeCaptureSuggestionsOrder(
  suggestions: CaptureSuggestion[],
  anchoredKeys: string[] | undefined
): { orderedSuggestions: CaptureSuggestion[]; nextAnchoredKeys: string[] } {
  const { orderedItems, nextAnchoredKeys } = stabilizeOrderByKey(
    suggestions,
    (cap) => `${cap.nodeId}_${cap.sex}`,
    anchoredKeys
  );
  return { orderedSuggestions: orderedItems, nextAnchoredKeys };
}
