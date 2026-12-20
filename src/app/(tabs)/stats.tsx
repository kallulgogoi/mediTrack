import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { BarChart } from 'react-native-gifted-charts';

import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  LoadingSkeleton,
  ProgressRing,
  Screen,
  SectionHeader,
} from '@/components';
import { StatsRange, useStats } from '@/hooks/useStats';
import { colors, radius, spacing, typography } from '@/theme';

const RANGES: { label: string; value: StatsRange }[] = [
  { label: '7 days', value: '7d' },
  { label: '30 days', value: '30d' },
  { label: '90 days', value: '90d' },
  { label: 'All time', value: 'all' },
];

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function StatsScreen() {
  const router = useRouter();
  const [range, setRange] = useState<StatsRange>('7d');
  const [medicineFilterId, setMedicineFilterId] = useState<string | 'all'>('all');

  const stats = useStats(range, medicineFilterId);

  const timeDistributionData = [
    { label: 'Morn', value: stats.bucketCounts.Morning, frontColor: colors.primary },
    { label: 'Aft', value: stats.bucketCounts.Afternoon, frontColor: colors.success },
    { label: 'Eve', value: stats.bucketCounts.Evening, frontColor: colors.warning },
    { label: 'Night', value: stats.bucketCounts.Night, frontColor: '#A855F7' },
  ];

  const dailyBarData = stats.dailyAdherence.map((d) => ({
    label: d.label,
    value: d.value,
    frontColor: d.value >= 80 ? colors.success : d.value >= 50 ? colors.warning : colors.danger,
  }));

  const weekdayBarData = stats.weekdayMisses.map((count, idx) => ({
    label: WEEKDAY_LABELS[idx],
    value: count,
    frontColor: count > 0 ? colors.danger : colors.border,
  }));

  return (
    <Screen edges={['top']} padded={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SectionHeader
          title="Stats & Insights"
          subtitle="Track your adherence habits"
          actionLabel="History"
          onActionPress={() => router.push('/history')}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {RANGES.map((r) => (
            <Chip
              key={r.value}
              label={r.label}
              selected={range === r.value}
              onPress={() => setRange(r.value)}
            />
          ))}
        </ScrollView>

        {stats.medicines.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <Chip
              label="All Medicines"
              selected={medicineFilterId === 'all'}
              onPress={() => setMedicineFilterId('all')}
            />
            {stats.medicines.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={medicineFilterId === m.id}
                onPress={() => setMedicineFilterId(m.id)}
              />
            ))}
          </ScrollView>
        ) : null}

        {stats.loading ? (
          <View style={styles.skeletons}>
            <LoadingSkeleton height={130} borderRadius={radius.lg} />
            <LoadingSkeleton height={180} borderRadius={radius.lg} />
            <LoadingSkeleton height={180} borderRadius={radius.lg} />
          </View>
        ) : !stats.hasData ? (
          <EmptyState
            icon="stats-chart-outline"
            title="Not enough data yet"
            description="Mark a few doses in the Today tab to see your adherence charts and insights."
            actionLabel="Open History"
            onAction={() => router.push('/history')}
          />
        ) : (
          <>
            <Card elevated style={styles.adherenceCard}>
              <ProgressRing
                progress={stats.adherencePercent / 100}
                size={104}
                strokeWidth={10}
                color={
                  stats.adherencePercent >= 80
                    ? colors.success
                    : stats.adherencePercent >= 50
                      ? colors.warning
                      : colors.danger
                }
                sublabel="adherence"
              />
              <View style={styles.adherenceInfo}>
                <Text style={styles.adherenceHeading}>Overall Adherence</Text>
                {stats.trendDelta !== null ? (
                  <Badge
                    label={`${stats.trendDelta >= 0 ? '+' : ''}${stats.trendDelta}% vs prev`}
                    variant={stats.trendDelta >= 0 ? 'success' : 'danger'}
                  />
                ) : null}
                <Text style={styles.streakLine}>
                  Current streak: {stats.currentStreak}d · Best: {stats.bestStreak}d
                </Text>
              </View>
            </Card>

            <View style={styles.countsGrid}>
              <Card style={styles.countBox}>
                <Text style={[styles.countNum, { color: colors.success }]}>{stats.taken}</Text>
                <Text style={styles.countLabel}>Taken</Text>
              </Card>
              <Card style={styles.countBox}>
                <Text style={[styles.countNum, { color: colors.danger }]}>{stats.missed}</Text>
                <Text style={styles.countLabel}>Missed</Text>
              </Card>
              <Card style={styles.countBox}>
                <Text style={[styles.countNum, { color: colors.textSecondary }]}>
                  {stats.skipped}
                </Text>
                <Text style={styles.countLabel}>Skipped</Text>
              </Card>
              <Card style={styles.countBox}>
                <Text style={[styles.countNum, { color: colors.warning }]}>{stats.takenLate}</Text>
                <Text style={styles.countLabel}>Late</Text>
              </Card>
              <Card style={styles.countBox}>
                <Text style={[styles.countNum, { color: colors.primary }]}>
                  {stats.takenEarly}
                </Text>
                <Text style={styles.countLabel}>Early</Text>
              </Card>
            </View>

            {stats.insights.length > 0 ? (
              <Card style={styles.insightsCard}>
                <View style={styles.insightHeader}>
                  <Ionicons name="sparkles" size={18} color={colors.primary} />
                  <Text style={styles.insightTitle}>Smart Insights</Text>
                </View>
                {stats.insights.map((text, idx) => (
                  <Text key={idx} style={styles.insightItem}>
                    • {text}
                  </Text>
                ))}
              </Card>
            ) : null}

            <SectionHeader title="Daily Adherence (%)" />
            <Card style={styles.chartCard}>
              <BarChart
                data={dailyBarData}
                barWidth={16}
                spacing={10}
                roundedTop
                hideRules
                xAxisThickness={1}
                yAxisThickness={0}
                xAxisColor={colors.border}
                yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                xAxisLabelTextStyle={{ color: colors.textSecondary, fontSize: 10 }}
                noOfSections={4}
                maxValue={100}
                height={140}
              />
            </Card>

            <SectionHeader title="When Do I Take My Medicine?" />
            <Card style={styles.chartCard}>
              <BarChart
                data={timeDistributionData}
                barWidth={36}
                spacing={24}
                roundedTop
                hideRules
                xAxisThickness={1}
                yAxisThickness={0}
                xAxisColor={colors.border}
                yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                xAxisLabelTextStyle={{ color: colors.textSecondary, fontSize: 11 }}
                noOfSections={3}
                height={130}
              />
            </Card>

            <SectionHeader title="Misses by Day of Week" />
            <Card style={styles.chartCard}>
              <BarChart
                data={weekdayBarData}
                barWidth={24}
                spacing={16}
                roundedTop
                hideRules
                xAxisThickness={1}
                yAxisThickness={0}
                xAxisColor={colors.border}
                yAxisTextStyle={{ color: colors.textMuted, fontSize: 10 }}
                xAxisLabelTextStyle={{ color: colors.textSecondary, fontSize: 11 }}
                noOfSections={3}
                height={120}
              />
            </Card>

            <SectionHeader title="35-Day Adherence Heatmap" />
            <Card style={styles.heatmapCard}>
              <View style={styles.heatmapGrid}>
                {stats.heatmap.map((cell) => {
                  const bg =
                    cell.adherence === null
                      ? colors.surfaceElevated
                      : cell.adherence === 1
                        ? colors.success
                        : cell.adherence >= 0.5
                          ? 'rgba(34, 197, 94, 0.45)'
                          : colors.danger;
                  return (
                    <View
                      key={cell.date}
                      style={[styles.heatCell, { backgroundColor: bg }]}
                    />
                  );
                })}
              </View>
              <View style={styles.heatLegend}>
                <Text style={styles.legendText}>Missed</Text>
                <View style={[styles.legendDot, { backgroundColor: colors.danger }]} />
                <View style={[styles.legendDot, { backgroundColor: 'rgba(34, 197, 94, 0.45)' }]} />
                <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
                <Text style={styles.legendText}>100%</Text>
              </View>
            </Card>

            <SectionHeader title="Timing & Punctuality" />
            <Card style={styles.timingCard}>
              <View style={styles.timingRow}>
                <Text style={styles.timingLabel}>Average Delay</Text>
                <Text style={styles.timingVal}>
                  {stats.avgDelayMinutes !== null ? `${stats.avgDelayMinutes} min` : '—'}
                </Text>
              </View>
              {stats.mostPunctual ? (
                <View style={styles.timingRow}>
                  <Text style={styles.timingLabel}>Most Punctual</Text>
                  <Text style={[styles.timingVal, { color: colors.success }]}>
                    {stats.mostPunctual.medicineName} ({stats.mostPunctual.avgDelayMinutes}m)
                  </Text>
                </View>
              ) : null}
              {stats.mostOftenLate ? (
                <View style={styles.timingRow}>
                  <Text style={styles.timingLabel}>Most Often Late</Text>
                  <Text style={[styles.timingVal, { color: colors.warning }]}>
                    {stats.mostOftenLate.medicineName} ({stats.mostOftenLate.avgDelayMinutes}m)
                  </Text>
                </View>
              ) : null}
            </Card>

            <SectionHeader title="Per-Medicine Ranking" />
            <Card style={styles.rankingCard}>
              {stats.medicineRankings.map((item) => (
                <View key={item.medicineId} style={styles.rankRow}>
                  <View style={styles.rankHeader}>
                    <Text style={styles.rankName}>{item.medicineName}</Text>
                    <Text style={styles.rankPct}>{item.adherencePercent}%</Text>
                  </View>
                  <View style={styles.rankTrack}>
                    <View
                      style={[
                        styles.rankBar,
                        {
                          width: `${item.adherencePercent}%`,
                          backgroundColor:
                            item.adherencePercent >= 80
                              ? colors.success
                              : item.adherencePercent >= 50
                                ? colors.warning
                                : colors.danger,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </Card>

            <Button
              title="View Full Calendar & History"
              variant="secondary"
              onPress={() => router.push('/history')}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.base,
    paddingBottom: spacing.xxxl,
    gap: spacing.base,
  },
  chipRow: {
    gap: spacing.sm,
  },
  skeletons: {
    gap: spacing.md,
  },
  adherenceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
  },
  adherenceInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  adherenceHeading: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  streakLine: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  countsGrid: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  countBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  countNum: {
    ...typography.h3,
  },
  countLabel: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textSecondary,
  },
  insightsCard: {
    gap: spacing.xs,
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: 2,
  },
  insightTitle: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  insightItem: {
    ...typography.body,
    color: colors.textPrimary,
  },
  chartCard: {
    paddingVertical: spacing.md,
    overflow: 'hidden',
  },
  heatmapCard: {
    gap: spacing.sm,
  },
  heatmapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  heatCell: {
    width: 24,
    height: 24,
    borderRadius: radius.xs,
  },
  heatLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  legendDot: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
  legendText: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textMuted,
  },
  timingCard: {
    gap: spacing.sm,
  },
  timingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timingLabel: {
    ...typography.body,
    color: colors.textSecondary,
  },
  timingVal: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  rankingCard: {
    gap: spacing.md,
  },
  rankRow: {
    gap: 6,
  },
  rankHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rankName: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  rankPct: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  rankTrack: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceElevated,
    overflow: 'hidden',
  },
  rankBar: {
    height: 8,
    borderRadius: radius.full,
  },
});
