import { GoogleGenAI, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in environment secrets. Configure it in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface VocalBiomarkerAnalysis {
  transcript: string;
  vocalJitterScore: number;
  respiratoryCadence: string;
  fatigueLevel: string;
  triageBoostScore: number;
  urgencyLabel: 'ROUTINE' | 'URGENT' | 'EMERGENCY';
  summary: string;
}

export async function analyzeVocalBiomarkersWithGemini(params: {
  notesText: string;
  audioBase64?: string;
  audioMimeType?: string;
}): Promise<VocalBiomarkerAnalysis> {
  const ai = getGeminiClient();

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (params.audioBase64 && params.audioMimeType) {
    parts.push({
      inlineData: {
        mimeType: params.audioMimeType,
        data: params.audioBase64,
      },
    });
  }

  parts.push({
    text: [
      'Analyze this patient pre-triage voice check-in for vocal biomarker indicators (breathlessness, vocal tremor/jitter, speech fatigue, distress cadence).',
      params.notesText ? `Patient intake context: "${params.notesText}"` : '',
      'Provide: transcript (accurate verbatim or concise summary of spoken symptoms), vocalJitterScore (0.05 to 0.95), respiratoryCadence (Steady, Elevated, Labored, or Shallow), fatigueLevel (Low, Moderate, or High), triageBoostScore (0 to 35 integer priority boost), urgencyLabel (ROUTINE, URGENT, or EMERGENCY), and a 1-2 sentence clinical summary.',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are VoicePulse AI, a clinical pre-triage vocal biomarker analyzer. Evaluate acoustic distress cues and symptom speech conservatively without diagnosing.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          transcript: { type: Type.STRING },
          vocalJitterScore: { type: Type.NUMBER },
          respiratoryCadence: { type: Type.STRING },
          fatigueLevel: { type: Type.STRING },
          triageBoostScore: { type: Type.INTEGER },
          urgencyLabel: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response from VoicePulse AI model.');
  }
  const parsed = JSON.parse(rawText) as VocalBiomarkerAnalysis;
  return {
    transcript: parsed.transcript || params.notesText || 'Voice check-in recorded',
    vocalJitterScore: Math.min(0.95, Math.max(0.05, Number(parsed.vocalJitterScore || 0.2))),
    respiratoryCadence: parsed.respiratoryCadence || 'Steady',
    fatigueLevel: parsed.fatigueLevel || 'Low',
    triageBoostScore: Math.min(35, Math.max(0, Math.round(Number(parsed.triageBoostScore || 5)))),
    urgencyLabel:
      parsed.urgencyLabel === 'EMERGENCY' || parsed.urgencyLabel === 'URGENT'
        ? parsed.urgencyLabel
        : 'ROUTINE',
    summary: parsed.summary || 'Vocal triage completed.',
  };
}

export interface ConsultSoapResult {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  empathyScore: number;
  doctorTalkRatio: number;
  patientTalkRatio: number;
}

export async function generateSoapNoteWithGemini(params: {
  transcript: string;
  patientName: string;
  symptoms: string;
}): Promise<ConsultSoapResult> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [
      `Patient: ${params.patientName}`,
      `Presenting Symptoms: ${params.symptoms || 'General consultation'}`,
      `Consultation Transcript / Clinical Dialogue:\n${params.transcript}`,
      'Convert this dialogue into structured SOAP notes (Subjective, Objective, Assessment, Plan), estimate doctorTalkRatio and patientTalkRatio (summing to 100), and compute an empathyScore (60-99) reflecting active listening and clarity.',
    ].join('\n\n'),
    config: {
      systemInstruction:
        'You are ConsultLens, an ambient clinical scribe and communication analyzer. Produce crisp, structured medical SOAP documentation.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subjective: { type: Type.STRING },
          objective: { type: Type.STRING },
          assessment: { type: Type.STRING },
          plan: { type: Type.STRING },
          empathyScore: { type: Type.INTEGER },
          doctorTalkRatio: { type: Type.INTEGER },
          patientTalkRatio: { type: Type.INTEGER },
        },
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response from ConsultLens scribe.');
  }
  const parsed = JSON.parse(rawText) as ConsultSoapResult;
  const docRatio = Math.min(85, Math.max(15, Math.round(parsed.doctorTalkRatio || 45)));
  return {
    subjective: parsed.subjective || params.symptoms || 'Patient reports presenting symptoms.',
    objective: parsed.objective || 'Vitals and targeted examination documented.',
    assessment: parsed.assessment || 'Clinical evaluation in progress.',
    plan: parsed.plan || 'Follow-up care and medication counseling.',
    empathyScore: Math.min(99, Math.max(60, Math.round(parsed.empathyScore || 88))),
    doctorTalkRatio: docRatio,
    patientTalkRatio: 100 - docRatio,
  };
}

export interface MediLensScanResult {
  name: string;
  dosageSchedule: string;
  abnormalFlags: string;
  clinicalSummary: string;
}

export async function scanPillOrLabWithGemini(params: {
  itemType: 'PILL' | 'LAB_REPORT';
  imageBase64?: string;
  mimeType?: string;
  textInput?: string;
}): Promise<MediLensScanResult> {
  const ai = getGeminiClient();

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (params.imageBase64 && params.mimeType) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType,
        data: params.imageBase64,
      },
    });
  }

  parts.push({
    text:
      params.itemType === 'PILL'
        ? `Extract the active medication name, strength, and dosage schedule from this pill strip or bottle${params.textInput ? ` (notes: ${params.textInput})` : ''}. Flag any caution warnings.`
        : `Extract the key lab panel name, values, and any abnormal biomarkers (such as kidney eGFR/creatinine, liver ALT/AST, HbA1c, lipid or CBC elevations) from this report${params.textInput ? ` (notes: ${params.textInput})` : ''}. Summarize clearly in plain language.`,
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are MediLens, a medical OCR & biomarker extraction assistant. Provide accurate, structured extraction for the patient health vault.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          dosageSchedule: { type: Type.STRING },
          abnormalFlags: { type: Type.STRING },
          clinicalSummary: { type: Type.STRING },
        },
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response from MediLens scanner.');
  }
  const parsed = JSON.parse(rawText) as MediLensScanResult;
  return {
    name: parsed.name || 'Scanned Clinical Record',
    dosageSchedule: parsed.dosageSchedule || 'As directed',
    abnormalFlags: parsed.abnormalFlags || 'None detected',
    clinicalSummary: parsed.clinicalSummary || 'Item added to MediLens profile.',
  };
}
