import type { MedicationItem } from '../types.ts';

export interface AspectSentimentResult {
  sentimentLabel: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
  sentimentScore: number; // 0.0 - 1.0
  aspects: {
    punctuality: number;
    diagnosisClarity: number;
    bedsideManner: number;
  };
}

const POSITIVE_WORDS = [
  'clear',
  'thorough',
  'kind',
  'attentive',
  'listened',
  'punctual',
  'on time',
  'helpful',
  'accurate',
  'empathetic',
  'reassuring',
  'professional',
  'fast',
  'excellent',
  'great',
  'explained',
  'caring',
  'calm',
];

const NEGATIVE_WORDS = [
  'late',
  'delayed',
  'rushed',
  'dismissive',
  'rude',
  'unclear',
  'confusing',
  'waited',
  'slow',
  'cold',
  'unhelpful',
  'disappointed',
  'ignored',
  'bad',
];

export function analyzeReviewSentiment(
  rating: number,
  comment: string,
): AspectSentimentResult {
  const text = comment.toLowerCase();
  let posHits = 0;
  let negHits = 0;

  for (const w of POSITIVE_WORDS) {
    if (text.includes(w)) posHits += 1;
  }
  for (const w of NEGATIVE_WORDS) {
    if (text.includes(w)) negHits += 1;
  }

  const baseFromRating = Math.min(1, Math.max(0, rating / 5));
  const lexicalDelta = (posHits - negHits) * 0.06;
  const sentimentScore = Number(
    Math.min(0.99, Math.max(0.08, baseFromRating * 0.75 + 0.15 + lexicalDelta)).toFixed(2),
  );

  const sentimentLabel: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' =
    sentimentScore >= 0.65 ? 'POSITIVE' : sentimentScore >= 0.42 ? 'NEUTRAL' : 'NEGATIVE';

  const baseAspect = Math.min(5, Math.max(1.5, rating));
  const punctualityAdj =
    text.includes('on time') || text.includes('punctual') || text.includes('fast')
      ? 0.3
      : text.includes('late') || text.includes('waited') || text.includes('delayed')
        ? -0.8
        : 0;
  const clarityAdj =
    text.includes('explained') || text.includes('clear') || text.includes('thorough')
      ? 0.3
      : text.includes('unclear') || text.includes('confusing') || text.includes('rushed')
        ? -0.7
        : 0;
  const mannerAdj =
    text.includes('kind') || text.includes('empathetic') || text.includes('listened')
      ? 0.3
      : text.includes('rude') || text.includes('dismissive') || text.includes('cold')
        ? -0.8
        : 0;

  return {
    sentimentLabel,
    sentimentScore,
    aspects: {
      punctuality: Number(Math.min(5, Math.max(1, baseAspect + punctualityAdj)).toFixed(1)),
      diagnosisClarity: Number(Math.min(5, Math.max(1, baseAspect + clarityAdj)).toFixed(1)),
      bedsideManner: Number(Math.min(5, Math.max(1, baseAspect + mannerAdj)).toFixed(1)),
    },
  };
}

export interface DrugInteractionWarning {
  severity: 'CRITICAL' | 'MODERATE';
  drugA: string;
  conflictWith: string;
  clinicalEffect: string;
  recommendation: string;
}

interface InteractionRule {
  groupA: string[];
  groupB: string[];
  severity: 'CRITICAL' | 'MODERATE';
  clinicalEffect: string;
  recommendation: string;
}

const INTERACTION_RULES: InteractionRule[] = [
  {
    groupA: ['warfarin', 'coumadin', 'apixaban', 'rivaroxaban'],
    groupB: ['aspirin', 'ibuprofen', 'naproxen', 'diclofenac', 'ketorolac'],
    severity: 'CRITICAL',
    clinicalEffect: 'High risk of severe gastrointestinal or intracranial hemorrhage.',
    recommendation: 'Avoid concurrent NSAIDs; consider acetaminophen for analgesia.',
  },
  {
    groupA: ['sumatriptan', 'rizatriptan', 'zolmitriptan'],
    groupB: ['sertraline', 'fluoxetine', 'escitalopram', 'venlafaxine', 'duloxetine'],
    severity: 'CRITICAL',
    clinicalEffect: 'Potential Serotonin Syndrome (autonomic instability, hyperreflexia).',
    recommendation: 'Monitor closely or select non-serotonergic migraine prophylaxis.',
  },
  {
    groupA: ['lisinopril', 'enalapril', 'ramipril', 'losartan'],
    groupB: ['spironolactone', 'potassium', 'amiloride'],
    severity: 'MODERATE',
    clinicalEffect: 'Additive risk of clinically significant hyperkalemia.',
    recommendation: 'Check serum potassium and eGFR within 7 days of initiation.',
  },
  {
    groupA: ['verapamil', 'diltiazem'],
    groupB: ['metoprolol', 'atenolol', 'propranolol', 'carvedilol'],
    severity: 'CRITICAL',
    clinicalEffect: 'Severe additive bradycardia and AV nodal conduction block.',
    recommendation: 'Avoid non-DHP calcium channel blocker + beta-blocker combination.',
  },
  {
    groupA: ['azithromycin', 'clarithromycin', 'ciprofloxacin'],
    groupB: ['amiodarone', 'sotalol', 'ondansetron', 'haloperidol'],
    severity: 'CRITICAL',
    clinicalEffect: 'Prolonged QTc interval elevating Torsades de Pointes arrhythmia risk.',
    recommendation: 'Select non-QT prolonging antibiotic alternative.',
  },
  {
    groupA: ['metformin'],
    groupB: ['ciprofloxacin', 'contrast', 'prednisone'],
    severity: 'MODERATE',
    clinicalEffect: 'Fluctuating glycemic control or elevated lactic acidosis stress.',
    recommendation: 'Counsel patient on glucose monitoring and hydration.',
  },
];

const ALLERGY_MAP: Array<{ allergyKeywords: string[]; drugKeywords: string[]; risk: string }> = [
  {
    allergyKeywords: ['penicillin', 'beta-lactam'],
    drugKeywords: ['amoxicillin', 'ampicillin', 'augmentin', 'penicillin', 'piperacillin'],
    risk: 'Anaphylactic cross-reactivity risk with Beta-Lactam penicillin class.',
  },
  {
    allergyKeywords: ['sulfa', 'sulfonamide'],
    drugKeywords: ['sulfamethoxazole', 'bactrim', 'sulfasalazine', 'furosemide'],
    risk: 'Severe hypersensitivity / Stevens-Johnson reaction risk with sulfonamides.',
  },
  {
    allergyKeywords: ['nsaid', 'aspirin', 'ibuprofen'],
    drugKeywords: ['aspirin', 'ibuprofen', 'naproxen', 'ketorolac', 'diclofenac'],
    risk: 'Bronchospasm / urticaria reaction risk in NSAID-sensitive patients.',
  },
  {
    allergyKeywords: ['statin'],
    drugKeywords: ['atorvastatin', 'rosuvastatin', 'simvastatin'],
    risk: 'Documented statin intolerance / myopathy risk.',
  },
];

export function checkDrugInteractionsAndAllergies(params: {
  draftMedications: MedicationItem[];
  historicalMedications: MedicationItem[];
  patientAllergies: string;
  scannedItems?: Array<{ name: string; abnormalFlags: string; itemType: string }>;
}): { hasCriticalConflict: boolean; warnings: DrugInteractionWarning[] } {
  const warnings: DrugInteractionWarning[] = [];
  const allergyText = params.patientAllergies.toLowerCase();
  const scannedPills = (params.scannedItems ?? [])
    .filter((i) => i.itemType === 'PILL')
    .map((i) => i.name.trim())
    .filter(Boolean);
  const labFlagsText = (params.scannedItems ?? [])
    .filter((i) => i.itemType === 'LAB_REPORT')
    .map((i) => `${i.name} ${i.abnormalFlags}`.toLowerCase())
    .join(' ');

  const draftNames = params.draftMedications
    .map((m) => m.name.trim())
    .filter(Boolean);
  const allCombined = [
    ...draftNames,
    ...params.historicalMedications.map((m) => m.name.trim()).filter(Boolean),
    ...scannedPills,
  ];

  // 1. Check patient allergy records & lab biomarkers against drafted drugs
  for (const draft of draftNames) {
    const dLower = draft.toLowerCase();
    for (const rule of ALLERGY_MAP) {
      const hasAllergy = rule.allergyKeywords.some((k) => allergyText.includes(k));
      const matchesDrug = rule.drugKeywords.some((k) => dLower.includes(k));
      if (hasAllergy && matchesDrug) {
        warnings.push({
          severity: 'CRITICAL',
          drugA: draft,
          conflictWith: `Recorded Allergy (${params.patientAllergies})`,
          clinicalEffect: rule.risk,
          recommendation: `Contraindicated: substitute ${draft} with a non-cross-reactive class.`,
        });
      }
    }

    if (
      (labFlagsText.includes('creatinine') ||
        labFlagsText.includes('egfr') ||
        labFlagsText.includes('renal')) &&
      ['metformin', 'ibuprofen', 'naproxen', 'ketorolac', 'lisinopril'].some((k) =>
        dLower.includes(k),
      )
    ) {
      warnings.push({
        severity: 'CRITICAL',
        drugA: draft,
        conflictWith: 'MediLens Renal Biomarker Flag',
        clinicalEffect: 'Elevated renal clearance strain noted in scanned lab report.',
        recommendation: `Adjust renal dosing or substitute ${draft} after checking eGFR.`,
      });
    }
  }

  // 2. Check drafted drugs against active/historical/scanned medications & co-prescribed items
  for (const draft of draftNames) {
    const dLower = draft.toLowerCase();
    for (const other of allCombined) {
      if (other.toLowerCase() === dLower) continue;
      const oLower = other.toLowerCase();

      for (const rule of INTERACTION_RULES) {
        const matchAB =
          rule.groupA.some((k) => dLower.includes(k)) &&
          rule.groupB.some((k) => oLower.includes(k));
        const matchBA =
          rule.groupB.some((k) => dLower.includes(k)) &&
          rule.groupA.some((k) => oLower.includes(k));

        if (matchAB || matchBA) {
          const exists = warnings.some(
            (w) =>
              (w.drugA === draft && w.conflictWith === other) ||
              (w.drugA === other && w.conflictWith === draft),
          );
          if (!exists) {
            warnings.push({
              severity: rule.severity,
              drugA: draft,
              conflictWith: other,
              clinicalEffect: rule.clinicalEffect,
              recommendation: rule.recommendation,
            });
          }
        }
      }
    }
  }

  return {
    hasCriticalConflict: warnings.some((w) => w.severity === 'CRITICAL'),
    warnings,
  };
}
