import { format } from 'date-fns';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { extractDateFromLog } from '@/services/doseEngine';
import { DoseLog, Medicine, UserProfile } from '@/types';

function escapeCsv(val: string | number | null | undefined): string {
  const s = val == null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function exportDoseHistoryCsv(logs: DoseLog[]): Promise<void> {
  const header = [
    'Scheduled Date',
    'Scheduled Time',
    'Medicine',
    'Status',
    'Taken At',
    'Delay (min)',
    'Skip Reason',
    'Note',
  ].join(',');

  const sorted = [...logs].sort((a, b) =>
    `${b.scheduledDate}_${b.scheduledTime}`.localeCompare(
      `${a.scheduledDate}_${a.scheduledTime}`
    )
  );

  const rows = sorted.map((log) => {
    const takenDate = extractDateFromLog(log);
    return [
      escapeCsv(log.scheduledDate),
      escapeCsv(log.scheduledTime),
      escapeCsv(log.medicineName),
      escapeCsv(log.status),
      escapeCsv(takenDate ? format(takenDate, 'yyyy-MM-dd HH:mm') : ''),
      escapeCsv(log.delayMinutes),
      escapeCsv(log.skipReason),
      escapeCsv(log.note),
    ].join(',');
  });

  const csv = [header, ...rows].join('\n');
  const file = new File(Paths.cache, 'meditrack-dose-history.csv');
  file.write(csv);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export MediTrack Dose History (CSV)',
    });
  }
}

export async function exportAdherenceSummaryPdf(
  profile: UserProfile | null,
  medicines: Medicine[],
  logs: DoseLog[],
  adherencePercent: number
): Promise<void> {
  const taken = logs.filter((l) => l.status === 'taken').length;
  const missed = logs.filter((l) => l.status === 'missed').length;
  const skipped = logs.filter((l) => l.status === 'skipped').length;

  const medRows = medicines
    .map(
      (m) => `
      <tr>
        <td>${m.name}</td>
        <td>${m.dosage} ${m.unit}</td>
        <td>${m.instructions}</td>
        <td>${m.isActive ? 'Active' : 'Paused'}</td>
      </tr>`
    )
    .join('');

  const recentRows = [...logs]
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate))
    .slice(0, 40)
    .map(
      (l) => `
      <tr>
        <td>${l.scheduledDate}</td>
        <td>${l.scheduledTime}</td>
        <td>${l.medicineName}</td>
        <td>${l.status.toUpperCase()}</td>
        <td>${l.delayMinutes != null ? `${l.delayMinutes}m` : '-'}</td>
      </tr>`
    )
    .join('');

  const html = `
    <html>
      <head>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 24px; color: #111827; }
          h1 { color: #1D4ED8; margin-bottom: 4px; }
          .meta { color: #6B7280; margin-bottom: 20px; font-size: 13px; }
          .summary { display: flex; gap: 16px; margin-bottom: 24px; }
          .box { background: #F3F4F6; padding: 12px 16px; border-radius: 8px; }
          .box strong { display: block; font-size: 20px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 12px; }
          th, td { border-bottom: 1px solid #E5E7EB; padding: 8px; text-align: left; }
          th { background: #F9FAFB; font-weight: 600; }
        </style>
      </head>
      <body>
        <h1>MediTrack Adherence Report</h1>
        <div class="meta">Patient: ${profile?.displayName ?? 'MediTrack User'} · Generated ${format(new Date(), 'MMM d, yyyy h:mm a')}</div>
        <div class="summary">
          <div class="box"><span>Adherence</span><strong>${adherencePercent}%</strong></div>
          <div class="box"><span>Taken</span><strong>${taken}</strong></div>
          <div class="box"><span>Missed</span><strong>${missed}</strong></div>
          <div class="box"><span>Skipped</span><strong>${skipped}</strong></div>
        </div>
        <h3>Medicines (${medicines.length})</h3>
        <table>
          <thead><tr><th>Name</th><th>Dosage</th><th>Instructions</th><th>Status</th></tr></thead>
          <tbody>${medRows || '<tr><td colspan="4">No medicines</td></tr>'}</tbody>
        </table>
        <h3>Recent Dose History (up to 40 entries)</h3>
        <table>
          <thead><tr><th>Date</th><th>Time</th><th>Medicine</th><th>Status</th><th>Delay</th></tr></thead>
          <tbody>${recentRows || '<tr><td colspan="5">No dose logs</td></tr>'}</tbody>
        </table>
      </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Share MediTrack Summary Report (PDF)',
    });
  }
}
