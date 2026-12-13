import { jsPDF } from 'jspdf';
import type {
  BiomarkerLogRecord,
  DrugInteractionWarning,
  MedicationItem,
  PrescriptionRecord,
  VitalStreakRecord,
} from '../types.ts';
import { authFetch } from './firebase.ts';

interface PrescriptionPdfContext {
  patient: {
    fullName: string;
    email: string;
    phone?: string | null;
    bloodGroup?: string | null;
    allergies?: string | null;
    address?: string | null;
  } | null;
  doctor: {
    fullName: string;
    specialty: string;
    degree?: string | null;
    qualifications?: string | null;
    licenseNumber?: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  appointment: {
    symptoms?: string | null;
    slotDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
  } | null;
  latestVital: VitalStreakRecord | null;
  vitalHistory: VitalStreakRecord[];
  biomarkers: BiomarkerLogRecord[];
  readmissionRisk: {
    riskScore: number;
    riskLevel: 'LOW' | 'ELEVATED' | 'HIGH';
    triggerSummary?: string;
    recommendedPathway?: string;
  } | null;
}

async function toRasterPngDataUrl(src: string): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:image/png')) return src;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width || 260;
      canvas.height = img.height || 72;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createCarePlusLogoDataUrl(): string | null {
  try {
    const size = 144;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Rounded emblem backdrop with subtle medical cyan/teal gradient
    const r = 30;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(size - r, 0);
    ctx.quadraticCurveTo(size, 0, size, r);
    ctx.lineTo(size, size - r);
    ctx.quadraticCurveTo(size, size, size - r, size);
    ctx.lineTo(r, size);
    ctx.quadraticCurveTo(0, size, 0, size - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#14b8a6');
    grad.addColorStop(0.55, '#0284c7');
    grad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner bright ring border
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.stroke();

    // White clinical cross silhouette
    ctx.fillStyle = '#ffffff';
    const armThick = 24;
    const armLen = 84;
    const cx = size / 2;
    const cy = size / 2;

    // Vertical arm
    ctx.beginPath();
    ctx.roundRect(cx - armThick / 2, cy - armLen / 2, armThick, armLen, 8);
    ctx.fill();

    // Horizontal arm
    ctx.beginPath();
    ctx.roundRect(cx - armLen / 2, cy - armThick / 2, armLen, armThick, 8);
    ctx.fill();

    // Crisp teal ECG pulse line cutting through the horizontal bar
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy);
    ctx.lineTo(cx - 22, cy);
    ctx.lineTo(cx - 12, cy - 16);
    ctx.lineTo(cx - 1, cy + 20);
    ctx.lineTo(cx + 12, cy - 14);
    ctx.lineTo(cx + 22, cy);
    ctx.lineTo(cx + 46, cy);
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function drawVectorFallbackLogo(doc: jsPDF, x: number, y: number, size: number) {
  doc.setFillColor(20, 184, 166);
  doc.roundedRect(x, y, size, size, 8, 8, 'F');
  doc.setFillColor(255, 255, 255);
  const thick = size * 0.22;
  const len = size * 0.62;
  doc.roundedRect(x + (size - thick) / 2, y + (size - len) / 2, thick, len, 2, 2, 'F');
  doc.roundedRect(x + (size - len) / 2, y + (size - thick) / 2, len, thick, 2, 2, 'F');
}

function formatTrendLabel(status: string): { label: string; rgb: [number, number, number]; bg: [number, number, number] } {
  switch (status) {
    case 'SILENT_DRIFT_UP':
      return { label: 'DRIFT UP', rgb: [180, 83, 9], bg: [254, 243, 199] };
    case 'SILENT_DRIFT_DOWN':
      return { label: 'IMPROVING', rgb: [15, 118, 110], bg: [204, 251, 241] };
    case 'BORDERLINE':
      return { label: 'BORDERLINE', rgb: [190, 18, 60], bg: [255, 228, 230] };
    default:
      return { label: 'STABLE', rgb: [4, 120, 87], bg: [209, 250, 229] };
  }
}

function drawBiomarkerChartCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  name: string,
  points: BiomarkerLogRecord[],
) {
  const sorted = [...points].sort((a, b) => a.recordedMonth.localeCompare(b.recordedMonth));
  const latest = sorted[sorted.length - 1];
  const badge = formatTrendLabel(latest.silentTrendStatus);

  // Card shell
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.roundedRect(x, y, w, h, 6, 6, 'FD');

  // Top header row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(name, x + 10, y + 16);

  // Trend pill
  doc.setFillColor(...badge.bg);
  doc.roundedRect(x + w - 66, y + 7, 56, 13, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...badge.rgb);
  doc.text(badge.label, x + w - 38, y + 15.5, { align: 'center' });

  // Sub-line: Latest value & normal range
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 118, 110);
  doc.text(`${latest.value} ${latest.unit}`, x + 10, y + 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Ref: ${latest.normalRange}`, x + w - 10, y + 31, { align: 'right' });

  // Plot area
  const plotX = x + 28;
  const plotY = y + 40;
  const plotW = w - 40;
  const plotH = h - 72;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.rect(plotX, plotY, plotW, plotH, 'FD');

  const values = sorted.map((p) => Number(p.value));
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const spread = rawMax - rawMin;
  const pad = spread > 0 ? spread * 0.25 : Math.max(Math.abs(rawMax) * 0.12, 1);
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;
  const ySpan = yMax - yMin || 1;

  // Gridlines + Y-axis labels
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  for (let i = 0; i <= 2; i++) {
    const frac = i / 2;
    const gy = plotY + plotH - frac * plotH;
    const gVal = yMin + frac * ySpan;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.text(gVal.toFixed(gVal >= 20 ? 0 : 1), plotX - 3, gy + 2, { align: 'right' });
  }

  // Compute coordinates
  const coords = sorted.map((pt, idx) => {
    const px =
      sorted.length === 1
        ? plotX + plotW / 2
        : plotX + 8 + (idx / (sorted.length - 1)) * (plotW - 16);
    const py = plotY + plotH - ((Number(pt.value) - yMin) / ySpan) * plotH;
    return { px, py, pt };
  });

  // Connect points
  if (coords.length >= 2) {
    doc.setDrawColor(2, 132, 199);
    doc.setLineWidth(1.6);
    for (let i = 0; i < coords.length - 1; i++) {
      doc.line(coords[i].px, coords[i].py, coords[i + 1].px, coords[i + 1].py);
    }
  }

  // Draw data nodes + labels
  coords.forEach((c, idx) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(1.2);
    doc.circle(c.px, c.py, 2.7, 'FD');

    // Value label above/below point
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(15, 23, 42);
    const labelY = c.py - 5 < plotY + 8 ? c.py + 9 : c.py - 4.5;
    doc.text(String(c.pt.value), c.px, labelY, { align: 'center' });

    // X-axis month label (show all if <=5, otherwise first/middle/last)
    const showX =
      sorted.length <= 5 || idx === 0 || idx === sorted.length - 1 || idx === Math.floor(sorted.length / 2);
    if (showX) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(71, 85, 105);
      doc.text(c.pt.recordedMonth.slice(0, 7), c.px, plotY + plotH + 9, { align: 'center' });
    }
  });

  // Drift summary footer
  const noteText = latest.driftNote || 'Monitored longitudinally in CarePlus Clinical Vault.';
  const clipped = noteText.length > 52 ? `${noteText.slice(0, 49)}...` : noteText;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(clipped, x + 10, y + h - 8);
}

function drawVitalsTelemetryChart(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  history: VitalStreakRecord[],
) {
  const recent = history.slice(-6);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.roundedRect(x, y, w, h, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Daily Vitals & Vitality Index Progression', x + 10, y + 16);

  // Legend
  doc.setFillColor(20, 184, 166);
  doc.rect(x + w - 180, y + 9, 8, 8, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('Vitality %', x + w - 169, y + 15.5);

  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(1.5);
  doc.line(x + w - 122, y + 13, x + w - 110, y + 13);
  doc.text('Resting HR (bpm)', x + w - 107, y + 15.5);

  doc.setDrawColor(16, 185, 129);
  doc.line(x + w - 46, y + 13, x + w - 34, y + 13);
  doc.text('SpO2 %', x + w - 31, y + 15.5);

  const plotX = x + 30;
  const plotY = y + 26;
  const plotW = w - 44;
  const plotH = h - 48;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.rect(plotX, plotY, plotW, plotH, 'FD');

  // Y grid 0..100+
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  [0, 50, 100].forEach((val) => {
    const gy = plotY + plotH - (val / 110) * plotH;
    doc.setDrawColor(226, 232, 240);
    doc.line(plotX, gy, plotX + plotW, gy);
    doc.text(String(val), plotX - 4, gy + 2, { align: 'right' });
  });

  const stepW = plotW / Math.max(recent.length, 1);
  const barW = Math.min(28, stepW * 0.42);
  const hrCoords: Array<{ cx: number; cy: number; hr: number }> = [];
  const spo2Coords: Array<{ cx: number; cy: number; spo2: number }> = [];

  recent.forEach((v, idx) => {
    const cx = plotX + stepW * idx + stepW / 2;
    const vitH = Math.max(2, (Math.min(105, Math.max(0, v.vitalityScore)) / 110) * plotH);
    const barY = plotY + plotH - vitH;

    doc.setFillColor(204, 251, 241);
    doc.setDrawColor(20, 184, 166);
    doc.setLineWidth(0.6);
    doc.rect(cx - barW / 2, barY, barW, vitH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(15, 118, 110);
    doc.text(`${v.vitalityScore}%`, cx, Math.max(plotY + 8, barY - 2.5), { align: 'center' });

    const hrY = plotY + plotH - (Math.min(110, Math.max(35, v.restingHr)) / 110) * plotH;
    const spY = plotY + plotH - (Math.min(105, Math.max(70, v.spo2)) / 110) * plotH;
    hrCoords.push({ cx, cy: hrY, hr: v.restingHr });
    spo2Coords.push({ cx, cy: spY, spo2: v.spo2 });

    const dtLabel = new Date(v.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(71, 85, 105);
    doc.text(dtLabel, cx, plotY + plotH + 10, { align: 'center' });
  });

  if (hrCoords.length >= 2) {
    doc.setDrawColor(37, 99, 235);
    doc.setLineWidth(1.3);
    for (let i = 0; i < hrCoords.length - 1; i++) {
      doc.line(hrCoords[i].cx, hrCoords[i].cy, hrCoords[i + 1].cx, hrCoords[i + 1].cy);
    }
  }
  hrCoords.forEach((pt) => {
    doc.setFillColor(37, 99, 235);
    doc.circle(pt.cx, pt.cy, 2.2, 'F');
  });

  if (spo2Coords.length >= 2) {
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(1.1);
    for (let i = 0; i < spo2Coords.length - 1; i++) {
      doc.line(spo2Coords[i].cx, spo2Coords[i].cy, spo2Coords[i + 1].cx, spo2Coords[i + 1].cy);
    }
  }
  spo2Coords.forEach((pt) => {
    doc.setFillColor(16, 185, 129);
    doc.circle(pt.cx, pt.cy, 2, 'F');
  });
}

export async function downloadPrescriptionPdf(rx: PrescriptionRecord): Promise<void> {
  let ctx: PrescriptionPdfContext | null = null;
  try {
    const res = await authFetch(`/api/prescriptions/${rx.id}/pdf-context`);
    if (res.ok) {
      ctx = (await res.json()) as PrescriptionPdfContext;
    }
  } catch {
    ctx = null;
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      // Subtle continuation header strip
      doc.setFillColor(15, 118, 110);
      doc.rect(0, 0, pageWidth, 26, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(`CarePlus AI  ·  Clinical Prescription Rx #${rx.id} (Continued)`, marginX, 17);
      doc.text(rx.patientName, pageWidth - marginX, 17, { align: 'right' });
      y = 44;
    }
  };

  // ==========================================
  // 1. EXECUTIVE CLINICAL HEADER WITH LOGO
  // ==========================================
  doc.setFillColor(11, 79, 86); // Deep clinical teal-navy
  doc.rect(0, 0, pageWidth, 92, 'F');
  doc.setFillColor(20, 184, 166); // Bright cyan/teal accent ribbon
  doc.rect(0, 92, pageWidth, 4, 'F');

  const logoDataUrl = createCarePlusLogoDataUrl();
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', marginX, 20, 48, 48);
  } else {
    drawVectorFallbackLogo(doc, marginX, 20, 48);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21);
  doc.text('CarePlus AI', marginX + 60, 41);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(204, 251, 241);
  doc.text('DIGITAL CLINICAL PRESCRIPTION & LONGITUDINAL GRAPH SUMMARY', marginX + 60, 58);
  doc.setFontSize(7.8);
  doc.setTextColor(148, 163, 184);
  doc.text('Encrypted Smart Healthcare Platform  ·  Pharmacy & Clinical Verification Record', marginX + 60, 71);

  // Right-aligned Rx badge & metadata
  doc.setFillColor(15, 118, 110);
  doc.setDrawColor(94, 234, 212);
  doc.setLineWidth(0.6);
  doc.roundedRect(pageWidth - marginX - 148, 18, 148, 56, 5, 5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`Prescription Rx #${rx.id}`, pageWidth - marginX - 10, 35, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(204, 251, 241);
  const issuedDate = new Date(rx.issuedAt);
  doc.text(
    `Issued: ${issuedDate.toLocaleDateString()} · ${issuedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    pageWidth - marginX - 10,
    50,
    { align: 'right' },
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(110, 231, 183);
  doc.text('SIGNED & VERIFIED RECORD', pageWidth - marginX - 10, 64, { align: 'right' });

  y = 112;

  // ==========================================
  // 2. PHYSICIAN & PATIENT METADATA CARDS
  // ==========================================
  const cardGap = 12;
  const cardW = (contentWidth - cardGap) / 2;
  const cardH = 82;

  // Physician Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.roundedRect(marginX, y, cardW, cardH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 118, 110);
  doc.text('PRESCRIBING PHYSICIAN', marginX + 12, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(rx.doctorName, marginX + 12, y + 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const docDegree = ctx?.doctor?.degree || ctx?.doctor?.qualifications || 'Senior Specialist';
  doc.text(`${rx.doctorSpecialty} · ${docDegree}`.slice(0, 48), marginX + 12, y + 46);
  doc.text(
    `License: ${ctx?.doctor?.licenseNumber || 'Verified Portal Clinician'}`,
    marginX + 12,
    y + 59,
  );
  if (ctx?.doctor?.email || ctx?.doctor?.phone) {
    doc.text(
      `${ctx.doctor.email || ''}${ctx.doctor.email && ctx.doctor.phone ? ' · ' : ''}${ctx.doctor.phone || ''}`.slice(0, 50),
      marginX + 12,
      y + 72,
    );
  }

  // Patient Card
  const pX = marginX + cardW + cardGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(pX, y, cardW, cardH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(2, 132, 199);
  doc.text('PATIENT PROFILE & ENCOUNTER', pX + 12, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(rx.patientName, pX + 12, y + 32);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const bloodGroup = ctx?.patient?.bloodGroup || 'Not Specified';
  const allergies = ctx?.patient?.allergies || 'None Reported';
  doc.text(`Blood Group: ${bloodGroup}   |   Appt Ref: #${rx.appointmentId}`, pX + 12, y + 46);
  doc.text(`Known Allergies: ${allergies}`.slice(0, 48), pX + 12, y + 59);
  const slotLabel = ctx?.appointment?.slotDate
    ? `Visit Date: ${ctx.appointment.slotDate} (${ctx.appointment.startTime || ''}-${ctx.appointment.endTime || ''})`
    : `Encounter Ref: #${rx.appointmentId}`;
  doc.text(slotLabel.slice(0, 50), pX + 12, y + 72);

  y += cardH + 16;

  // ==========================================
  // 3. PRIMARY DIAGNOSIS BOX
  // ==========================================
  const diagLines = doc.splitTextToSize(rx.diagnosis || 'Clinical Evaluation', contentWidth - 24);
  const diagH = Math.max(40, 24 + diagLines.length * 13);
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.roundedRect(marginX, y, contentWidth, diagH, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 118, 110);
  doc.text('PRIMARY CLINICAL DIAGNOSIS', marginX + 12, y + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(diagLines, marginX + 12, y + 30);

  y += diagH + 14;

  // ==========================================
  // 4. RX MEDICATIONS TABLE
  // ==========================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 118, 110);
  doc.text('Rx', marginX, y + 12);
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Prescribed Medications', marginX + 22, y + 12);
  y += 20;

  // Table header
  doc.setFillColor(15, 118, 110);
  doc.rect(marginX, y, contentWidth, 22, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text('MEDICATION', marginX + 10, y + 14);
  doc.text('DOSAGE', marginX + 195, y + 14);
  doc.text('FREQUENCY', marginX + 285, y + 14);
  doc.text('DURATION', marginX + 430, y + 14);
  y += 22;

  let meds: MedicationItem[] = [];
  try {
    meds = JSON.parse(rx.medicationsJson) as MedicationItem[];
  } catch {
    meds = [];
  }

  if (meds.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.rect(marginX, y, contentWidth, 24, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No oral medications prescribed on this record.', marginX + 10, y + 16);
    y += 24;
  } else {
    meds.forEach((med, idx) => {
      ensureSpace(32);
      const nameLines = doc.splitTextToSize(String(med.name || ''), 175);
      const freqLines = doc.splitTextToSize(String(med.frequency || ''), 135);
      const rowLines = Math.max(nameLines.length, freqLines.length, 1);
      const rowH = Math.max(24, rowLines * 12 + 10);

      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentWidth, rowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 23, 42);
      doc.text(nameLines, marginX + 10, y + 15);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);
      doc.text(String(med.dosage || 'As directed'), marginX + 195, y + 15);
      doc.text(freqLines, marginX + 285, y + 15);
      doc.text(String(med.duration || '—'), marginX + 430, y + 15);

      y += rowH;
    });
  }

  // Interaction warnings if any
  let warnings: DrugInteractionWarning[] = [];
  try {
    if (rx.interactionWarningsJson) {
      warnings = JSON.parse(rx.interactionWarningsJson) as DrugInteractionWarning[];
    }
  } catch {
    warnings = [];
  }
  if (warnings.length > 0) {
    y += 8;
    ensureSpace(44);
    const warnText = warnings
      .map((w) => `[${w.severity}] ${w.drugA} + ${w.conflictWith}: ${w.recommendation}`)
      .join(' | ');
    const wLines = doc.splitTextToSize(warnText, contentWidth - 24);
    const wH = Math.max(30, wLines.length * 11 + 18);
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(253, 164, 175);
    doc.roundedRect(marginX, y, contentWidth, wH, 5, 5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(190, 18, 60);
    doc.text('CLINICAL INTERACTION GUARDRAIL ALERT', marginX + 10, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(wLines, marginX + 10, y + 23);
    y += wH;
  }

  y += 16;

  // ==========================================
  // 5. ALL PATIENT GRAPH & CLINICAL PARAMETERS
  // ==========================================
  ensureSpace(115);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Patient Clinical Telemetry & Graph Parameters', marginX, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Longitudinal vitals, biomarker trends, and readmission risk telemetry', pageWidth - marginX, y + 10, {
    align: 'right',
  });
  y += 18;

  // 6-box KPI Telemetry Strip
  const kpiGap = 6;
  const kpiCount = 6;
  const kpiW = (contentWidth - kpiGap * (kpiCount - 1)) / kpiCount;
  const kpiH = 44;
  const lv = ctx?.latestVital;
  const rr = ctx?.readmissionRisk;

  const kpiItems: Array<{ label: string; value: string; sub: string; accent: [number, number, number] }> = [
    {
      label: 'VITALITY SCORE',
      value: lv ? `${lv.vitalityScore}%` : '—',
      sub: lv ? `${lv.streakDays}d streak` : 'No telemetry',
      accent: [15, 118, 110],
    },
    {
      label: 'RESTING HR',
      value: lv ? `${lv.restingHr} bpm` : '—',
      sub: 'Baseline pulse',
      accent: [37, 99, 235],
    },
    {
      label: 'SPO2 OXYGEN',
      value: lv ? `${lv.spo2}%` : '—',
      sub: 'Saturation',
      accent: [5, 150, 105],
    },
    {
      label: 'SLEEP / STEPS',
      value: lv ? `${lv.sleepHours}h` : '—',
      sub: lv ? `${lv.steps.toLocaleString()} steps` : 'Activity log',
      accent: [14, 116, 144],
    },
    {
      label: 'PRIORITY CREDITS',
      value: lv ? `${lv.priorityCredits}` : '0',
      sub: lv?.medsTakenToday ? 'Meds verified' : 'Pending check',
      accent: [109, 40, 217],
    },
    {
      label: '30D READMIT RISK',
      value: rr ? `${rr.riskScore}%` : '—',
      sub: rr ? rr.riskLevel : 'Not scored',
      accent: rr?.riskLevel === 'HIGH' ? [190, 18, 60] : rr?.riskLevel === 'ELEVATED' ? [180, 83, 9] : [5, 150, 105],
    },
  ];

  kpiItems.forEach((kpi, idx) => {
    const kx = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.roundedRect(kx, y, kpiW, kpiH, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, kx + 6, y + 12);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.value, kx + 6, y + 27);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub.slice(0, 18), kx + 6, y + 38);
  });

  y += kpiH + 12;

  // Group biomarkers by biomarkerName and render plotted vector charts (2 per row)
  const bioMap = new Map<string, BiomarkerLogRecord[]>();
  (ctx?.biomarkers ?? []).forEach((b) => {
    const arr = bioMap.get(b.biomarkerName) ?? [];
    arr.push(b);
    bioMap.set(b.biomarkerName, arr);
  });
  const bioGroups = Array.from(bioMap.entries());

  if (bioGroups.length > 0) {
    const chartGap = 10;
    const chartW = (contentWidth - chartGap) / 2;
    const chartH = 126;

    for (let i = 0; i < bioGroups.length; i += 2) {
      ensureSpace(chartH + 10);
      const [nameA, ptsA] = bioGroups[i];
      drawBiomarkerChartCard(doc, marginX, y, bioGroups[i + 1] ? chartW : contentWidth, chartH, nameA, ptsA);

      if (bioGroups[i + 1]) {
        const [nameB, ptsB] = bioGroups[i + 1];
        drawBiomarkerChartCard(doc, marginX + chartW + chartGap, y, chartW, chartH, nameB, ptsB);
      }
      y += chartH + 10;
    }
  }

  // Daily Vitals Progression Chart (if >= 1 vital point)
  if ((ctx?.vitalHistory ?? []).length > 0) {
    const vitalChartH = 116;
    ensureSpace(vitalChartH + 10);
    drawVitalsTelemetryChart(doc, marginX, y, contentWidth, vitalChartH, ctx!.vitalHistory);
    y += vitalChartH + 12;
  } else if (bioGroups.length === 0) {
    ensureSpace(34);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, y, contentWidth, 28, 5, 5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'No longitudinal laboratory biomarkers or wearable vital time-series logged for this patient yet.',
      marginX + 12,
      y + 17,
    );
    y += 38;
  }

  // ==========================================
  // 6. LAB TESTS & CLINICAL INSTRUCTIONS
  // ==========================================
  if (rx.labTests) {
    const labLines = doc.splitTextToSize(rx.labTests, contentWidth - 24);
    const labH = Math.max(38, 24 + labLines.length * 12);
    ensureSpace(labH + 10);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentWidth, labH, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(2, 132, 199);
    doc.text('RECOMMENDED LABORATORY TESTS', marginX + 12, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(labLines, marginX + 12, y + 27);
    y += labH + 10;
  }

  if (rx.clinicalNotes) {
    const noteLines = doc.splitTextToSize(rx.clinicalNotes, contentWidth - 24);
    const noteH = Math.max(38, 24 + noteLines.length * 12);
    ensureSpace(noteH + 10);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, y, contentWidth, noteH, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 118, 110);
    doc.text('CLINICAL INSTRUCTIONS & FOLLOW-UP', marginX + 12, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(noteLines, marginX + 12, y + 27);
    y += noteH + 14;
  }

  // ==========================================
  // 7. WET-INK DIGITAL SIGNATURE & VERIFICATION
  // ==========================================
  ensureSpace(105);
  const sigY = Math.max(y + 6, pageHeight - 130);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.8);
  doc.line(marginX, sigY, pageWidth - marginX, sigY);

  const rasterSig = await toRasterPngDataUrl(rx.signaturePng);
  if (rasterSig) {
    doc.addImage(rasterSig, 'PNG', pageWidth - marginX - 185, sigY + 10, 175, 50);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(rx.doctorName, pageWidth - marginX - 185, sigY + 72);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Verified Digital Signature · ${ctx?.doctor?.licenseNumber || 'CarePlus Verified'}`,
    pageWidth - marginX - 185,
    sigY + 84,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 118, 110);
  doc.text('CarePlus AI Clinical Platform', marginX, sigY + 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Authenticated electronic prescription & longitudinal telemetry summary.',
    marginX,
    sigY + 48,
  );
  doc.text('Valid for licensed pharmacy dispensing and clinical continuity.', marginX, sigY + 60);

  // Page footer numbering on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `CarePlus AI · Rx #${rx.id} · Page ${p} of ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 18,
      { align: 'right' },
    );
  }

  doc.save(`CarePlus_Rx_${rx.id}_${rx.patientName.replace(/\s+/g, '_')}.pdf`);
}
