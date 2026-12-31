export const genetonFr = {
  'geneton.badge': 'Mode Génétons',
  'geneton.exitBtn': 'Mode Succès',
  'geneton.status.producing': 'Production G9×G9 active',
  'geneton.status.bootstrapping': 'Amorçage G9 ({a}/{t} · {b}/{t})',
  'geneton.status.singleG9': '1 seule G9 en stock',
  'geneton.status.none': 'Aucune G9 en stock',
  'geneton.methodToggle': 'Méthode G9',
  'geneton.waveSummary': '~{genetons} génétons · ≈ {scrolls} {scrollLabel}',
  'geneton.scrollSingular': 'puissant parchemin',
  'geneton.scrollPlural': 'puissants parchemins',
  'geneton.targetLabel': 'G10 cible',
  'geneton.targetAuto': 'Auto (meilleur stock G9)',
  'geneton.floorLabel': 'Plancher / G9',
  'geneton.dupG1Label': 'G1 de duplication',
  'geneton.dupLevelLabel': 'Niv. G9×G1',
  'geneton.methodTitle': 'Méthode G9 — Optimisation des Génétons',
  'geneton.methodBlock1Title': '1. Cœur de boucle G9 × G9 → G10',
  'geneton.methodBlock1Body':
    'Chaque succès G9 × G9 rapporte 1 000 génétons (500 + 500) et produit une G10 à extraire ou vendre.',
  'geneton.methodBlock2Title': '2. Duplication G9 × G1 pure',
  'geneton.methodBlock2Body':
    'Une G9 croisée avec une G1 sauvage / pure au niveau 1 optimise la création de G1 porteuses de la couleur G9 (rendement maximal).',
  'geneton.methodBlock3Title': '3. Relais Porteuse × G1 pure',
  'geneton.methodBlock3Body':
    'Les G1 porteuses sont recroisées avec des G1 pures pour régénérer la souche G9 sans puiser dans les G9 de production.',
  'geneton.methodBlock4Title': '4. Règle stricte de clonage',
  'geneton.methodBlock4Body':
    'Ne jamais cloner ou mélanger une G1 porteuse avec une G1 sauvage / pure : les deux seaux restent strictement séparés.',
  'geneton.kpi.estGenetons': 'Génétons estimés',
  'geneton.kpi.scrolls': 'Équiv. puissants parch.',
  'geneton.kpi.g10Extractions': 'Extractions G10',
  'geneton.kpi.activeCarriers': 'G1 porteuses',
} as const;

export const genetonEn: Record<keyof typeof genetonFr, string> = {
  'geneton.badge': 'Genetons Mode',
  'geneton.exitBtn': 'Achievements Mode',
  'geneton.status.producing': 'G9×G9 production active',
  'geneton.status.bootstrapping': 'Bootstrapping G9 ({a}/{t} · {b}/{t})',
  'geneton.status.singleG9': 'Only 1 G9 in stock',
  'geneton.status.none': 'No G9 in stock',
  'geneton.methodToggle': 'G9 Method',
  'geneton.waveSummary': '~{genetons} genetons · ≈ {scrolls} {scrollLabel}',
  'geneton.scrollSingular': 'powerful scroll',
  'geneton.scrollPlural': 'powerful scrolls',
  'geneton.targetLabel': 'Target G10',
  'geneton.targetAuto': 'Auto (best G9 stock)',
  'geneton.floorLabel': 'Floor / G9',
  'geneton.dupG1Label': 'Duplication G1',
  'geneton.dupLevelLabel': 'G9×G1 Lv.',
  'geneton.methodTitle': 'G9 Method — Genetons Optimization',
  'geneton.methodBlock1Title': '1. Core loop G9 × G9 → G10',
  'geneton.methodBlock1Body':
    'Each G9 × G9 success yields 1,000 genetons (500 + 500) and produces a G10 to extract or sell.',
  'geneton.methodBlock2Title': '2. G9 × pure G1 duplication',
  'geneton.methodBlock2Body':
    'Crossing a G9 with a wild/pure G1 at level 1 maximizes G1 carriers carrying the G9 color (peak yield).',
  'geneton.methodBlock3Title': '3. Carrier × pure G1 relay',
  'geneton.methodBlock3Body':
    'G1 carriers are crossed back with pure G1s to regenerate the G9 strain without draining production G9s.',
  'geneton.methodBlock4Title': '4. Strict cloning rule',
  'geneton.methodBlock4Body':
    'Never clone or mix a G1 carrier with a wild/pure G1: both buckets remain strictly separated.',
  'geneton.kpi.estGenetons': 'Est. genetons',
  'geneton.kpi.scrolls': 'Equiv. powerful scrolls',
  'geneton.kpi.g10Extractions': 'G10 extractions',
  'geneton.kpi.activeCarriers': 'G1 carriers',
};
