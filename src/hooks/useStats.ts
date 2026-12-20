import { useEffect, useMemo, useState } from 'react';
import { addDays, format, parseISO, startOfDay, subDays } from 'date-fns';

import {
  extractDateFromLog,
  getTimeOfDayBucket,
  TimeOfDayBucket,
} from '@/services/doseEngine';
import { getDoseLogsInRange } from '@/services/doseLogs';
import { isFirebaseConfigured } from '@/services/firebase';
import { useAuthStore } from '@/store/useAuthStore';
import { useDoseLogsStore } from '@/store/useDoseLogsStore';
import { useMedicinesStore } from '@/store/useMedicinesStore';
import { DoseLog } from '@/types';
import { formatTime12h } from '@/utils/schedule';

export type StatsRange = '7d' | '30d' | '90d' | 'all';

const RANGE_DAYS: Record<Exclude<StatsRange, 'all'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface MedicineRankingItem {
  medicineId: string;
  medicineName: string;
  taken: number;
  missed: number;
  adherencePercent: number;
  avgDelayMinutes: number | null;
}

export interface HeatmapCell {
  date: string;
  adherence: number | null; // 0..1 or null if no doses
  hasMissed: boolean;
}

export function useStats(range: StatsRange, medicineFilterId: string | 'all') {
  const user = useAuthStore((s) => s.user);
  const medicines = useMedicinesStore((s) => s.medicines);
  const recentLogs = useDoseLogsStore((s) => s.logs);

  const [rangeLogs, setRangeLogs] = useState<DoseLog[] | null>(null);
  const [loadedRange, setLoadedRange] = useState<StatsRange | null>(null);
  const loading =
    range !== '7d' && Boolean(isFirebaseConfigured && user?.uid && loadedRange !== range);

  useEffect(() => {
    if (!isFirebaseConfigured || !user?.uid || range === '7d') {
      return;
    }

    let cancelled = false;
    const today = startOfDay(new Date());
    const days = range === '30d' ? 60 : range === '90d' ? 180 : 365;
    const startStr = format(subDays(today, days), 'yyyy-MM-dd');
    const endStr = format(today, 'yyyy-MM-dd');

    getDoseLogsInRange(user.uid, startStr, endStr)
      .then((data) => {
        if (!cancelled) setRangeLogs(data);
      })
      .catch((err) => {
        console.warn('Failed to fetch stats range logs:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadedRange(range);
      });

    return () => {
      cancelled = true;
    };
  }, [range, user?.uid]);

  const allLogs = range === '7d' ? recentLogs : (rangeLogs ?? recentLogs);

  const stats = useMemo(() => {
    const today = startOfDay(new Date());
    const todayStr = format(today, 'yyyy-MM-dd');
    const periodDays = range === 'all' ? 365 : RANGE_DAYS[range];
    const periodStartStr = format(subDays(today, periodDays - 1), 'yyyy-MM-dd');
    const prevStartStr = format(subDays(today, periodDays * 2 - 1), 'yyyy-MM-dd');

    const medFiltered =
      medicineFilterId === 'all'
        ? allLogs
        : allLogs.filter((l) => l.medicineId === medicineFilterId);

    const currentLogs = medFiltered.filter(
      (l) => l.scheduledDate >= periodStartStr && l.scheduledDate <= todayStr
    );
    const prevLogs = medFiltered.filter(
      (l) => l.scheduledDate >= prevStartStr && l.scheduledDate < periodStartStr
    );

    const takenLogs = currentLogs.filter((l) => l.status === 'taken');
    const missedLogs = currentLogs.filter((l) => l.status === 'missed');
    const skippedLogs = currentLogs.filter((l) => l.status === 'skipped');

    const taken = takenLogs.length;
    const missed = missedLogs.length;
    const skipped = skippedLogs.length;
    const adherenceDenominator = taken + missed;
    const adherencePercent =
      adherenceDenominator > 0 ? Math.round((taken / adherenceDenominator) * 100) : 0;

    const prevTaken = prevLogs.filter((l) => l.status === 'taken').length;
    const prevMissed = prevLogs.filter((l) => l.status === 'missed').length;
    const prevDenom = prevTaken + prevMissed;
    const prevAdherence = prevDenom > 0 ? Math.round((prevTaken / prevDenom) * 100) : null;
    const trendDelta = prevAdherence !== null ? adherencePercent - prevAdherence : null;

    const takenLate = takenLogs.filter(
      (l) => l.delayMinutes != null && l.delayMinutes > 5
    ).length;
    const takenEarly = takenLogs.filter(
      (l) => l.delayMinutes != null && l.delayMinutes < -5
    ).length;

    const delays = takenLogs
      .map((l) => l.delayMinutes)
      .filter((d): d is number => d != null);
    const avgDelayMinutes =
      delays.length > 0
        ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length)
        : null;

    // Streaks across all available logs
    const dayTotals = new Map<string, { taken: number; total: number }>();
    for (const log of medFiltered) {
      const entry = dayTotals.get(log.scheduledDate) ?? { taken: 0, total: 0 };
      if (log.status === 'taken' || log.status === 'missed') {
        entry.total += 1;
        if (log.status === 'taken') entry.taken += 1;
      }
      dayTotals.set(log.scheduledDate, entry);
    }

    let currentStreak = 0;
    let bestStreak = 0;
    let running = 0;
    const sortedDates = Array.from(dayTotals.keys()).sort();

    for (const d of sortedDates) {
      const info = dayTotals.get(d)!;
      if (info.total > 0 && info.taken === info.total) {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else if (info.total > 0) {
        running = 0;
      }
    }

    for (let offset = 0; offset < periodDays; offset += 1) {
      const dStr = format(subDays(today, offset), 'yyyy-MM-dd');
      const info = dayTotals.get(dStr);
      if (!info || info.total === 0) continue;
      if (info.taken === info.total) {
        currentStreak += 1;
      } else if (offset === 0) {
        continue;
      } else {
        break;
      }
    }

    // Time-of-day distribution ("When do I take my medicine?")
    const bucketCounts: Record<TimeOfDayBucket, number> = {
      Morning: 0,
      Afternoon: 0,
      Evening: 0,
      Night: 0,
    };
    for (const log of takenLogs) {
      const dt = extractDateFromLog(log);
      const time24 = dt ? format(dt, 'HH:mm') : log.scheduledTime;
      const bucket = getTimeOfDayBucket(time24);
      bucketCounts[bucket] += 1;
    }

    // Daily adherence bar chart (up to last 14 days in range for readability)
    const chartDays = Math.min(14, periodDays);
    const dailyAdherence = Array.from({ length: chartDays }, (_, idx) => {
      const d = subDays(today, chartDays - 1 - idx);
      const dStr = format(d, 'yyyy-MM-dd');
      const info = dayTotals.get(dStr);
      const value =
        info && info.total > 0 ? Math.round((info.taken / info.total) * 100) : 0;
      return {
        label: format(d, 'd'),
        value,
        date: dStr,
      };
    });

    // Weekday breakdown (misses by weekday)
    const weekdayMisses = [0, 0, 0, 0, 0, 0, 0];
    for (const log of missedLogs) {
      const d = parseISO(log.scheduledDate);
      if (!Number.isNaN(d.getTime())) {
        weekdayMisses[d.getDay()] += 1;
      }
    }
    const maxMissDayIdx = weekdayMisses.reduce(
      (bestIdx, val, idx, arr) => (val > arr[bestIdx] ? idx : bestIdx),
      0
    );

    // GitHub-style calendar heatmap (last 35 days = 5 weeks)
    const heatmapStart = subDays(today, 34);
    const heatmap: HeatmapCell[] = Array.from({ length: 35 }, (_, idx) => {
      const d = addDays(heatmapStart, idx);
      const dStr = format(d, 'yyyy-MM-dd');
      const info = dayTotals.get(dStr);
      if (!info || info.total === 0) {
        return { date: dStr, adherence: null, hasMissed: false };
      }
      return {
        date: dStr,
        adherence: info.taken / info.total,
        hasMissed: info.taken < info.total,
      };
    });

    // Per-medicine adherence ranking & average delay
    const medMap = new Map<
      string,
      { name: string; taken: number; missed: number; delays: number[] }
    >();
    for (const log of currentLogs) {
      const item = medMap.get(log.medicineId) ?? {
        name: log.medicineName,
        taken: 0,
        missed: 0,
        delays: [],
      };
      if (log.status === 'taken') {
        item.taken += 1;
        if (log.delayMinutes != null) item.delays.push(log.delayMinutes);
      } else if (log.status === 'missed') {
        item.missed += 1;
      }
      medMap.set(log.medicineId, item);
    }

    const medicineRankings: MedicineRankingItem[] = Array.from(medMap.entries())
      .map(([medicineId, data]) => {
        const denom = data.taken + data.missed;
        return {
          medicineId,
          medicineName: data.name,
          taken: data.taken,
          missed: data.missed,
          adherencePercent: denom > 0 ? Math.round((data.taken / denom) * 100) : 0,
          avgDelayMinutes:
            data.delays.length > 0
              ? Math.round(data.delays.reduce((a, b) => a + b, 0) / data.delays.length)
              : null,
        };
      })
      .sort((a, b) => b.adherencePercent - a.adherencePercent);

    const withDelays = medicineRankings.filter((m) => m.avgDelayMinutes !== null);
    const mostPunctual =
      withDelays.length > 0
        ? [...withDelays].sort(
            (a, b) => Math.abs(a.avgDelayMinutes!) - Math.abs(b.avgDelayMinutes!)
          )[0]
        : null;
    const mostOftenLate =
      withDelays.length > 0
        ? [...withDelays].sort((a, b) => b.avgDelayMinutes! - a.avgDelayMinutes!)[0]
        : null;

    // Smart insights
    const insights: string[] = [];
    if (trendDelta !== null && trendDelta > 0) {
      insights.push(`Your adherence improved ${trendDelta}% compared to the previous period.`);
    } else if (trendDelta !== null && trendDelta < 0) {
      insights.push(`Your adherence dipped ${Math.abs(trendDelta)}% vs the previous period.`);
    }

    if (weekdayMisses[maxMissDayIdx] > 0) {
      insights.push(`You miss most doses on ${WEEKDAY_NAMES[maxMissDayIdx]}s.`);
    }

    if (mostOftenLate && mostOftenLate.avgDelayMinutes && mostOftenLate.avgDelayMinutes > 5) {
      const sampleLog = takenLogs.find((l) => l.medicineId === mostOftenLate.medicineId);
      if (sampleLog) {
        insights.push(
          `You usually take ${mostOftenLate.medicineName} (${formatTime12h(
            sampleLog.scheduledTime
          )}) about ${mostOftenLate.avgDelayMinutes} min late.`
        );
      }
    }

    return {
      hasData: currentLogs.length > 0,
      adherencePercent,
      trendDelta,
      currentStreak,
      bestStreak,
      taken,
      missed,
      skipped,
      takenLate,
      takenEarly,
      avgDelayMinutes,
      bucketCounts,
      dailyAdherence,
      weekdayMisses,
      heatmap,
      medicineRankings,
      mostPunctual,
      mostOftenLate,
      insights,
      currentLogs,
    };
  }, [allLogs, medicineFilterId, range]);

  return {
    loading,
    medicines,
    ...stats,
  };
}
