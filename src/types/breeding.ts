export type SpeciesId = 'dragodinde' | 'muldo' | 'volkorne';
export type Sex = 'M' | 'F';
export type FertilityStatus = 'fecond' | 'fertile' | 'sterile';

export interface MountNode {
  id: string;
  name: string;
  species: SpeciesId;
  generation: number; // 1..10
  colors: [string] | [string, string]; // Hex colors for visual chip
  colorKeys: [string] | [string, string]; // Canonical color keys
  stats: string[];
  recipes: [string, string][]; // Empty for G1; 1 or multiple parent pairs [parentAId, parentBId]
}

export interface SexCounts {
  M: number;
  F: number;
}

export interface StockCounts {
  fecond: SexCounts;  // Ready to mate right now (gauges at 20,000)
  fertile: SexCounts; // Newborn or cloned, needs enclosure gauges
  sterile: SexCounts; // Just mated, waiting for Extraction or Cloning
  sexEstimated?: Partial<Record<FertilityStatus, boolean>>;
}

export type SpeciesStock = Record<string, StockCounts>;

export interface SpeciesAchievements {
  captures: Record<string, boolean>; // G1 wild captures
  births: Record<string, boolean>;   // G2..G10 births
}

export interface SpeciesMakinaPolicy {
  optimakinaMinGen: number;         // Default: 7
  enableOddG5Optimakina: boolean;   // Default: true (when <= 2 pairs available for rare G5 jump)
  optimakinaMaxBaseRate: number;    // Default: 85 (%)
  enableAnimakinaOnBlock: boolean;  // Default: true (strict sex bottleneck, never G10)
}

export interface MakinaPolicy extends SpeciesMakinaPolicy {
  almanaxBonusActive: boolean;      // Default: false (+20% Takeza / Otoul)
}

export interface SpeciesSettings {
  parentLevel: number;              // Average parent level (1..200, default 40)
  enclosureCount: number;           // 1..6 enclosures (10 slots each, account-bound)
  targetNodeId: string | null;      // Optional focus on a single mount or null for all missing achievements
  targetGeneration: number | null;  // Optional focus up to generation G
  salvageOddSterile5050: boolean;   // Default: false (keep odd useful sterile safe for next cycle)
}

export type MakinaRecommendationType = 'none' | 'optimakina' | 'animakina_M' | 'animakina_F';

export interface MakinaRecommendation {
  type: MakinaRecommendationType;
  minMakinaGen: number;
  effectiveRate: number; // Target gen probability with this recommendation (0..100)
  baseRate: number;      // Target gen probability without Optimakina (0..100)
  reason: string;
  optimalLevelFor100: number; // Parent level needed per parent to hit 100%
}

export interface MatingLine {
  id: string;
  maleId: string;
  femaleId: string;
  targetId: string;
  targetGeneration: number;
  plannedCount: number;
  completedCount: number;
  targetSuccessesM: number;
  targetSuccessesF: number;
  failuresCount: number;
  isMissingAchievement: boolean;
  unlockedTargets: string[]; // Downstream missing achievements fed by targetId
  makina: MakinaRecommendation;
  expectedGenetonsPerSuccess: number;
}

export type ExtractionReason = 'g10_terminal' | 'branch_completed' | 'sex_surplus';

export interface ExtractionItem {
  nodeId: string;
  sex: Sex;
  count: number;
  generation: number;
  status: 'sterile' | 'fertile';
  reason: ExtractionReason;
  reasonLabel: string;
  expectedResources: number; // generation * count for G >= 2, 0 for G1
}

export type CloningPairKind =
  | 'identical'       // Same color + same sex -> 100% deterministic
  | 'same_color'      // Same color, M + F -> 100% color, 50/50 sex
  | 'mixed_useful'    // Different useful colors of same generation -> 50/50
  | 'salvage_50_50';  // 1 odd useful + 1 trash sterile -> 50% chance to save useful

export interface CloningSide {
  nodeId: string;
  sex: Sex;
}

export interface HeldCloningMount extends CloningSide {
  count?: number;
  reason?: string;
}

export interface CloningPairPlan {
  id: string;
  generation: number;
  kind: CloningPairKind;
  left: CloningSide;
  right: CloningSide;
  repeatCount: number;
  explanation: string;
  priorityScore: number;
  priorityHint?: string;
  decisionHint?: string;
}

export interface EstimatedSterileItem {
  nodeId: string;
  total: number;
  estM: number;
  estF: number;
}

export interface GenerationCloningPlan {
  generation: number;
  totalSterile: number;
  extractions: ExtractionItem[];
  fertileExtractions: ExtractionItem[];
  pairs: CloningPairPlan[];
  heldForNextCycle: HeldCloningMount[]; // Reserve steriles waiting for a partner or odd useful sterile kept safe
  estimatedSteriles: EstimatedSterileItem[];
}

export type CaptureUrgency = 'immediate' | 'pipeline' | 'longterm';

export interface CaptureSuggestion {
  nodeId: string;
  sex: Sex;
  urgency: CaptureUrgency;
  immediateCount: number;
  urgentCount?: number;
  relayCount?: number;
  recommendedCount: number;
  priorityScore: number;
  impactLabel: string;
  proportionPercent: number;
  reason: string;
}

export interface CaptureSessionTarget {
  nodeId: string;
  sex: Sex;
  target: number;
  done: number;
  urgency: CaptureUrgency;
  reason: string;
  impactLabel: string;
  recommendedCount: number;
  proportionPercent: number;
}

export interface CaptureSession {
  targets: Record<string, CaptureSessionTarget>;
  order: string[];
}

export type RestingUnblockAction = 'enclosure' | 'cloning' | 'captures' | 'none';

export interface RestingPartnerDiagnostic {
  partnerNodeId: string;
  partnerSex: Sex;
  targetNodeId?: string;
  fecondCount: number;
  engagedFecondCount: number;
  fertileCount: number;
  sterileCount: number;
  unblockAction: RestingUnblockAction;
}

export interface RestingMountInfo {
  nodeId: string;
  sex: Sex;
  count: number;
  reason: string;
  diagnostic?: RestingPartnerDiagnostic;
}
