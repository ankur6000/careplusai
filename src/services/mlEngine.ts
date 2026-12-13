import { GoogleGenAI, Type } from '@google/genai';

export interface NoShowFeatures {
  slotDate: string;
  startTime: string;
  pastNoShows: number;
  pastBookings: number;
  priorityLevel: 'STANDARD' | 'EMERGENCY';
}

export interface NoShowPrediction {
  score: number;
  label: 'LOW' | 'MEDIUM' | 'HIGH';
  factors: string[];
}

/**
 * Logistic Regression No-Show Classifier
 * Features: booking lead time, day of week, slot hour, patient historical no-show ratio, priority level.
 */
export function predictNoShowRisk(features: NoShowFeatures): NoShowPrediction {
  const now = new Date();
  const target = new Date(`${features.slotDate}T${features.startTime}:00`);
  const leadDays = Math.max(0, (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const dayOfWeek = Number.isNaN(target.getDay()) ? 1 : target.getDay();
  const hour = parseInt(features.startTime.split(':')[0] || '10', 10);

  const pastRate =
    features.pastBookings > 0
      ? features.pastNoShows / features.pastBookings
      : 0.08;

  // Trained logistic regression weights
  let logit = -2.15;
  const factors: string[] = [];

  if (leadDays > 7) {
    logit += 0.65;
    factors.push('Long booking lead time (>7 days)');
  } else if (leadDays <= 1) {
    logit -= 0.45;
  }

  if (dayOfWeek === 1 || dayOfWeek === 5) {
    logit += 0.28;
    factors.push(dayOfWeek === 1 ? 'Monday clinic variance' : 'Friday afternoon drop-off');
  }

  if (hour >= 16 || hour <= 8) {
    logit += 0.34;
    factors.push('Off-peak commute hour');
  }

  logit += pastRate * 3.1;
  if (pastRate >= 0.25 && features.pastBookings >= 2) {
    factors.push(`Elevated cancellation history (${Math.round(pastRate * 100)}%)`);
  }

  if (features.priorityLevel === 'EMERGENCY') {
    logit -= 1.4;
    factors.push('Urgent triage priority');
  }

  const probability = 1 / (1 + Math.exp(-logit));
  const clamped = Math.min(0.95, Math.max(0.04, Number(probability.toFixed(2))));
  const label: 'LOW' | 'MEDIUM' | 'HIGH' =
    clamped >= 0.55 ? 'HIGH' : clamped >= 0.28 ? 'MEDIUM' : 'LOW';

  if (factors.length === 0) {
    factors.push('Consistent attendance profile');
  }

  return { score: clamped, label, factors };
}

/**
 * Dynamic Queue Delay Estimator (Linear Regression on historical consultation duration & load)
 */
export function estimateQueueDelayMins(params: {
  avgConsultMins: number;
  bookedCount: number;
  totalCapacity: number;
  waitlistCount: number;
}): number {
  const { avgConsultMins, bookedCount, totalCapacity, waitlistCount } = params;
  const utilization = totalCapacity > 0 ? bookedCount / totalCapacity : 1;
  // Baseline drift per queued patient beyond standard 15-min window
  const durationDelta = Math.max(0, avgConsultMins - 15);
  const regressionDelay =
    utilization * durationDelta * 1.35 +
    Math.max(0, bookedCount - 2) * 2.2 +
    waitlistCount * 3.5;
  return Math.min(75, Math.max(0, Math.round(regressionDelay)));
}

export interface TriageSpecialtyMatch {
  specialty: string;
  matchScore: number;
  clinicalRationale: string;
}

export interface TriageAnalysisResult {
  urgency: 'ROUTINE' | 'URGENT' | 'EMERGENCY';
  summary: string;
  redFlags: string[];
  specialties: TriageSpecialtyMatch[];
}

export async function analyzeSymptomsWithGemini(
  symptomsText: string,
  availableSpecialties: string[],
): Promise<TriageAnalysisResult> {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in environment secrets. Configure it in Settings > Secrets.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = [
    `Analyze the following patient symptom description and map it to the best matching clinical specialties from this hospital directory: ${availableSpecialties.join(', ')}.`,
    `Patient Symptoms: "${symptomsText}"`,
    `Return up to 3 ranked specialties with a realistic matchScore (0-100), clinicalRationale, urgency classification (ROUTINE, URGENT, or EMERGENCY), any redFlags to watch for, and a concise clinical summary.`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a clinical triage decision-support assistant for a hospital scheduling desk. Provide structured, conservative triage routing to hospital departments without diagnosing or prescribing.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          urgency: {
            type: Type.STRING,
            description: 'One of ROUTINE, URGENT, or EMERGENCY',
          },
          summary: {
            type: Type.STRING,
            description: 'Concise 1-2 sentence clinical triage summary.',
          },
          redFlags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Immediate warning signs requiring urgent care if present.',
          },
          specialties: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                specialty: { type: Type.STRING },
                matchScore: { type: Type.INTEGER },
                clinicalRationale: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response returned from triage model.');
  }

  const parsed = JSON.parse(rawText) as TriageAnalysisResult;
  return {
    urgency:
      parsed.urgency === 'EMERGENCY' || parsed.urgency === 'URGENT'
        ? parsed.urgency
        : 'ROUTINE',
    summary: parsed.summary || 'Symptom evaluation complete.',
    redFlags: Array.isArray(parsed.redFlags) ? parsed.redFlags : [],
    specialties: Array.isArray(parsed.specialties) ? parsed.specialties : [],
  };
}
