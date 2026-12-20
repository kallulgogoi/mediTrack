import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { addDays, format, parse, parseISO } from 'date-fns';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';

import {
  Button,
  Card,
  Chip,
  Input,
  Screen,
  SectionHeader,
  Snackbar,
} from '@/components';
import {
  DOSAGE_UNITS,
  MEDICINE_COLORS,
  MEDICINE_FORMS,
  MEDICINE_INSTRUCTIONS,
  SCHEDULE_TYPES,
} from '@/constants/medicines';
import { useMedicines } from '@/hooks/useMedicines';
import { colors, radius, spacing, typography } from '@/theme';
import { formatScheduleSummary, formatTime12h, suggestDefaultTimes } from '@/utils/schedule';
import { MedicineFormValues, medicineFormSchema } from '@/utils/validation';

const WEEKDAY_TOGGLES = [
  { label: 'M', value: 1 },
  { label: 'T', value: 2 },
  { label: 'W', value: 3 },
  { label: 'T', value: 4 },
  { label: 'F', value: 5 },
  { label: 'S', value: 6 },
  { label: 'S', value: 0 },
] as const;

const MEDICINE_ICONS: (keyof typeof Ionicons.glyphMap)[] = [
  'medkit',
  'medical',
  'ellipse',
  'water',
  'fitness',
  'bandage',
  'flask',
  'heart',
];

type PickerTarget =
  | { kind: 'time'; index: number }
  | { kind: 'startDate' }
  | { kind: 'endDate' }
  | null;

export default function MedicineFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { medicines, createMedicine, updateMedicine } = useMedicines();

  const existing = useMemo(
    () => (id ? medicines.find((m) => m.id === id) : undefined),
    [id, medicines]
  );
  const isEditing = Boolean(existing);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isDirty },
  } = useForm<MedicineFormValues>({
    resolver: zodResolver(medicineFormSchema),
    defaultValues: existing
      ? {
          name: existing.name,
          dosage: String(existing.dosage),
          unit: existing.unit,
          form: existing.form,
          color: existing.color,
          icon: existing.icon,
          notes: existing.notes,
          instructions: existing.instructions,
          scheduleType: existing.schedule.type,
          daysOfWeek: existing.schedule.daysOfWeek,
          intervalDays: existing.schedule.intervalDays || 2,
          times: existing.schedule.times,
          startDate: existing.startDate,
          hasEndDate: Boolean(existing.endDate),
          endDate: existing.endDate ?? format(addDays(parseISO(existing.startDate), 7), 'yyyy-MM-dd'),
          trackStock: Boolean(existing.stock),
          stockRemaining: existing.stock ? String(existing.stock.remaining) : '30',
          refillThreshold: existing.stock ? String(existing.stock.refillThreshold) : '5',
        }
      : {
          name: '',
          dosage: '1',
          unit: 'tablet',
          form: 'tablet',
          color: MEDICINE_COLORS[0],
          icon: 'medkit',
          notes: '',
          instructions: 'anytime',
          scheduleType: 'daily',
          daysOfWeek: [1, 3, 5],
          intervalDays: 2,
          times: suggestDefaultTimes(1),
          startDate: todayStr,
          hasEndDate: false,
          endDate: format(addDays(new Date(), 7), 'yyyy-MM-dd'),
          trackStock: false,
          stockRemaining: '30',
          refillThreshold: '5',
        },
  });

  const watched = useWatch({ control });

  const schedulePreview = useMemo(() => {
    return formatScheduleSummary({
      type: watched.scheduleType ?? 'daily',
      daysOfWeek: watched.daysOfWeek ?? [],
      intervalDays: watched.intervalDays ?? 1,
      times: (watched.times ?? []).map((t, idx) => ({
        id: t.id ?? `dose_${idx + 1}`,
        time: t.time ?? '08:00',
      })),
    });
  }, [watched.daysOfWeek, watched.intervalDays, watched.scheduleType, watched.times]);

  const confirmDiscard = useCallback(
    (onDiscard: () => void) => {
      if (!isDirty) {
        onDiscard();
        return;
      }
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.confirm('Discard unsaved changes?')) {
          onDiscard();
        }
        return;
      }
      Alert.alert(
        'Discard changes?',
        'You have unsaved changes. Are you sure you want to leave?',
        [
          { text: 'Keep Editing', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: onDiscard },
        ]
      );
    },
    [isDirty]
  );

  React.useEffect(() => {
    const addListener = navigation.addListener as unknown as (
      event: string,
      cb: (e: {
        preventDefault: () => void;
        data: { action: Parameters<typeof navigation.dispatch>[0] };
      }) => void
    ) => () => void;

    const unsubscribe = addListener('beforeRemove', (e) => {
      if (!isDirty || saving) return;
      e.preventDefault();
      confirmDiscard(() => navigation.dispatch(e.data.action));
    });
    return unsubscribe;
  }, [confirmDiscard, isDirty, navigation, saving]);

  const handleDoseCountChange = (delta: number) => {
    const currentTimes = watched.times ?? [];
    const nextCount = Math.max(1, Math.min(8, currentTimes.length + delta));
    const nextTimes = suggestDefaultTimes(
      nextCount,
      currentTimes.map((t, idx) => ({
        id: t.id ?? `dose_${idx + 1}`,
        time: t.time ?? '08:00',
      }))
    );
    setValue('times', nextTimes, { shouldDirty: true, shouldValidate: true });
  };

  const handleToggleDay = (day: number) => {
    const current = watched.daysOfWeek ?? [];
    if (watched.scheduleType === 'weekly') {
      setValue('daysOfWeek', [day], { shouldDirty: true, shouldValidate: true });
      return;
    }
    const next = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day];
    setValue('daysOfWeek', next, { shouldDirty: true, shouldValidate: true });
  };

  const handlePickerChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setPickerTarget(null);
    }
    if (event.type === 'dismissed' || !selectedDate || !pickerTarget) {
      return;
    }

    if (pickerTarget.kind === 'time') {
      const formatted = format(selectedDate, 'HH:mm');
      const next = [...(watched.times ?? [])];
      const item = next[pickerTarget.index];
      if (item) {
        next[pickerTarget.index] = {
          id: item.id ?? `dose_${pickerTarget.index + 1}`,
          time: formatted,
        };
        setValue('times', next as { id: string; time: string }[], {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    } else if (pickerTarget.kind === 'startDate') {
      setValue('startDate', format(selectedDate, 'yyyy-MM-dd'), {
        shouldDirty: true,
        shouldValidate: true,
      });
    } else if (pickerTarget.kind === 'endDate') {
      setValue('endDate', format(selectedDate, 'yyyy-MM-dd'), {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  };

  const pickerValue = useMemo(() => {
    if (!pickerTarget) return new Date();
    if (pickerTarget.kind === 'time') {
      const timeStr = watched.times?.[pickerTarget.index]?.time ?? '08:00';
      return parse(timeStr, 'HH:mm', new Date());
    }
    if (pickerTarget.kind === 'startDate') {
      return parseISO(watched.startDate ?? todayStr);
    }
    return parseISO(watched.endDate ?? todayStr);
  }, [pickerTarget, todayStr, watched.endDate, watched.startDate, watched.times]);

  const onSubmit = async (values: MedicineFormValues) => {
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        dosage: Number(values.dosage),
        unit: values.unit,
        form: values.form,
        color: values.color,
        icon: values.icon,
        notes: values.notes.trim(),
        instructions: values.instructions,
        schedule: {
          type: values.scheduleType,
          daysOfWeek:
            values.scheduleType === 'weekdays' || values.scheduleType === 'weekly'
              ? values.daysOfWeek
              : [],
          intervalDays: values.scheduleType === 'everyNDays' ? values.intervalDays : 1,
          times: values.times,
        },
        startDate: values.startDate,
        endDate: values.hasEndDate ? values.endDate : null,
        stock: values.trackStock
          ? {
              remaining: Number(values.stockRemaining),
              refillThreshold: Number(values.refillThreshold),
            }
          : null,
        isActive: existing ? existing.isActive : true,
      };

      if (isEditing && existing) {
        await updateMedicine(existing.id, payload);
      } else {
        await createMedicine(payload);
      }

      router.back();
    } catch (err) {
      setSaving(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save medicine.');
    }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.topBar}>
        <Pressable onPress={() => confirmDiscard(() => router.back())} hitSlop={10}>
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>
          {isEditing ? 'Edit Medicine' : 'Add Medicine'}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.formBody}>
        <SectionHeader title="Basic Info" />
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Medicine Name"
              placeholder="e.g. Amoxicillin"
              leftIcon="medkit-outline"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.name?.message}
            />
          )}
        />

        <View style={styles.row}>
          <View style={styles.dosageInput}>
            <Controller
              control={control}
              name="dosage"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Dosage"
                  placeholder="500"
                  keyboardType="decimal-pad"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.dosage?.message}
                />
              )}
            />
          </View>
        </View>

        <Text style={styles.fieldLabel}>UNIT</Text>
        <View style={styles.chipWrap}>
          {DOSAGE_UNITS.map((u) => (
            <Chip
              key={u.value}
              label={u.label}
              selected={watched.unit === u.value}
              onPress={() => setValue('unit', u.value, { shouldDirty: true })}
            />
          ))}
        </View>

        <Text style={styles.fieldLabel}>FORM</Text>
        <View style={styles.chipWrap}>
          {MEDICINE_FORMS.map((f) => (
            <Chip
              key={f.value}
              label={f.label}
              selected={watched.form === f.value}
              onPress={() => setValue('form', f.value, { shouldDirty: true })}
            />
          ))}
        </View>

        <Text style={styles.fieldLabel}>INSTRUCTIONS</Text>
        <View style={styles.chipWrap}>
          {MEDICINE_INSTRUCTIONS.map((inst) => (
            <Chip
              key={inst.value}
              label={inst.label}
              selected={watched.instructions === inst.value}
              onPress={() => setValue('instructions', inst.value, { shouldDirty: true })}
            />
          ))}
        </View>

        <Text style={styles.fieldLabel}>COLOR & ICON</Text>
        <View style={styles.swatchRow}>
          {MEDICINE_COLORS.map((hex) => (
            <Pressable
              key={hex}
              onPress={() => setValue('color', hex, { shouldDirty: true })}
              style={[
                styles.colorCircle,
                { backgroundColor: hex },
                watched.color === hex && styles.colorSelected,
              ]}
            />
          ))}
        </View>

        <View style={styles.swatchRow}>
          {MEDICINE_ICONS.map((iconName) => {
            const selected = watched.icon === iconName;
            return (
              <Pressable
                key={iconName}
                onPress={() => setValue('icon', iconName, { shouldDirty: true })}
                style={[styles.iconBox, selected && styles.iconBoxSelected]}
              >
                <Ionicons
                  name={iconName}
                  size={20}
                  color={selected ? watched.color ?? colors.primary : colors.textSecondary}
                />
              </Pressable>
            );
          })}
        </View>

        <Controller
          control={control}
          name="notes"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Notes (Optional)"
              placeholder="Any special instructions or doctor notes"
              multiline
              numberOfLines={3}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.notes?.message}
            />
          )}
        />

        <SectionHeader title="Schedule" style={styles.sectionTop} />

        <Text style={styles.fieldLabel}>FREQUENCY</Text>
        <View style={styles.chipWrap}>
          {SCHEDULE_TYPES.map((st) => (
            <Chip
              key={st.value}
              label={st.label}
              selected={watched.scheduleType === st.value}
              onPress={() => {
                setValue('scheduleType', st.value, { shouldDirty: true, shouldValidate: true });
                if (st.value === 'weekly' && (watched.daysOfWeek?.length ?? 0) !== 1) {
                  setValue('daysOfWeek', [watched.daysOfWeek?.[0] ?? 1], {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }
              }}
            />
          ))}
        </View>

        {watched.scheduleType === 'weekdays' || watched.scheduleType === 'weekly' ? (
          <View style={styles.daysBlock}>
            <Text style={styles.fieldLabel}>
              {watched.scheduleType === 'weekly' ? 'SELECT DAY' : 'SELECT DAYS'}
            </Text>
            <View style={styles.daysRow}>
              {WEEKDAY_TOGGLES.map((day) => {
                const selected = (watched.daysOfWeek ?? []).includes(day.value);
                return (
                  <Pressable
                    key={`${day.label}-${day.value}`}
                    onPress={() => handleToggleDay(day.value)}
                    style={[styles.dayCircle, selected && styles.dayCircleSelected]}
                  >
                    <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                      {day.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {errors.daysOfWeek?.message ? (
              <Text style={styles.errorText}>{errors.daysOfWeek.message}</Text>
            ) : null}
          </View>
        ) : null}

        {watched.scheduleType === 'everyNDays' ? (
          <Card style={styles.stepperCard}>
            <Text style={styles.stepperLabel}>Every N days</Text>
            <View style={styles.stepperControls}>
              <Pressable
                onPress={() =>
                  setValue('intervalDays', Math.max(1, (watched.intervalDays ?? 2) - 1), {
                    shouldDirty: true,
                  })
                }
                style={styles.stepperBtn}
              >
                <Ionicons name="remove" size={18} color={colors.textPrimary} />
              </Pressable>
              <Text style={styles.stepperValue}>{watched.intervalDays ?? 2} days</Text>
              <Pressable
                onPress={() =>
                  setValue('intervalDays', Math.min(90, (watched.intervalDays ?? 2) + 1), {
                    shouldDirty: true,
                  })
                }
                style={styles.stepperBtn}
              >
                <Ionicons name="add" size={18} color={colors.textPrimary} />
              </Pressable>
            </View>
          </Card>
        ) : null}

        <Card style={styles.stepperCard}>
          <Text style={styles.stepperLabel}>How many times per day</Text>
          <View style={styles.stepperControls}>
            <Pressable onPress={() => handleDoseCountChange(-1)} style={styles.stepperBtn}>
              <Ionicons name="remove" size={18} color={colors.textPrimary} />
            </Pressable>
            <Text style={styles.stepperValue}>{watched.times?.length ?? 1}x</Text>
            <Pressable onPress={() => handleDoseCountChange(1)} style={styles.stepperBtn}>
              <Ionicons name="add" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>
        </Card>

        <View style={styles.timesList}>
          {(watched.times ?? []).map((doseTime, index) => (
            <Pressable
              key={doseTime.id ?? index}
              onPress={() => setPickerTarget({ kind: 'time', index })}
              style={styles.timeRow}
            >
              <View style={styles.timeRowLeft}>
                <Ionicons name="alarm-outline" size={18} color={colors.primary} />
                <Text style={styles.timeLabel}>Dose {index + 1}</Text>
              </View>
              <Text style={styles.timeValue}>{formatTime12h(doseTime.time ?? '08:00')}</Text>
            </Pressable>
          ))}
          {errors.times?.message ? (
            <Text style={styles.errorText}>{errors.times.message}</Text>
          ) : null}
        </View>

        <View style={styles.dateRow}>
          <Pressable
            onPress={() => setPickerTarget({ kind: 'startDate' })}
            style={styles.dateButton}
          >
            <Text style={styles.dateLabel}>START DATE</Text>
            <Text style={styles.dateValue}>{watched.startDate}</Text>
          </Pressable>

          {watched.hasEndDate ? (
            <Pressable
              onPress={() => setPickerTarget({ kind: 'endDate' })}
              style={styles.dateButton}
            >
              <Text style={styles.dateLabel}>END DATE</Text>
              <Text style={styles.dateValue}>{watched.endDate}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Set an end date / duration</Text>
          <Switch
            value={Boolean(watched.hasEndDate)}
            onValueChange={(val) =>
              setValue('hasEndDate', val, { shouldDirty: true, shouldValidate: true })
            }
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.white}
          />
        </View>
        {watched.hasEndDate ? (
          <View style={styles.chipWrap}>
            {[7, 14, 30].map((days) => (
              <Chip
                key={days}
                label={`${days} days`}
                onPress={() => {
                  const base = parseISO(watched.startDate ?? todayStr);
                  setValue('endDate', format(addDays(base, days), 'yyyy-MM-dd'), {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }}
              />
            ))}
          </View>
        ) : null}
        {errors.endDate?.message ? (
          <Text style={styles.errorText}>{errors.endDate.message}</Text>
        ) : null}

        <SectionHeader title="Stock Tracking" style={styles.sectionTop} />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Track remaining quantity & refill alerts</Text>
          <Switch
            value={Boolean(watched.trackStock)}
            onValueChange={(val) => setValue('trackStock', val, { shouldDirty: true })}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.white}
          />
        </View>

        {watched.trackStock ? (
          <View style={styles.stockInputsRow}>
            <View style={styles.flex1}>
              <Controller
                control={control}
                name="stockRemaining"
                render={({ field: { onChange, value } }) => (
                  <Input
                    label="Current Quantity"
                    keyboardType="number-pad"
                    value={value}
                    onChangeText={onChange}
                    error={errors.stockRemaining?.message}
                  />
                )}
              />
            </View>
            <View style={styles.flex1}>
              <Controller
                control={control}
                name="refillThreshold"
                render={({ field: { onChange, value } }) => (
                  <Input
                    label="Refill Alert At"
                    keyboardType="number-pad"
                    value={value}
                    onChangeText={onChange}
                    error={errors.refillThreshold?.message}
                  />
                )}
              />
            </View>
          </View>
        ) : null}

        <Card elevated style={styles.previewCard}>
          <Text style={styles.previewLabel}>SCHEDULE PREVIEW</Text>
          <Text style={styles.previewText}>{schedulePreview}</Text>
        </Card>

        <View style={styles.footerButtons}>
          <Button
            title="Cancel"
            variant="secondary"
            onPress={() => confirmDiscard(() => router.back())}
            style={styles.flex1}
          />
          <Button
            title={isEditing ? 'Save Changes' : 'Save Medicine'}
            onPress={() => {
              void handleSubmit(onSubmit)();
            }}
            loading={saving}
            style={styles.flex1}
          />
        </View>
      </View>

      {pickerTarget ? (
        <View style={styles.pickerContainer}>
          <DateTimePicker
            value={pickerValue}
            mode={pickerTarget.kind === 'time' ? 'time' : 'date'}
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            themeVariant="dark"
            onChange={handlePickerChange}
          />
          {Platform.OS === 'ios' ? (
            <Button
              title="Done"
              size="sm"
              onPress={() => setPickerTarget(null)}
              style={styles.iosDoneBtn}
            />
          ) : null}
        </View>
      ) : null}

      <Snackbar
        visible={Boolean(errorMsg)}
        message={errorMsg ?? ''}
        variant="error"
        onDismiss={() => setErrorMsg(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  headerTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  formBody: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  dosageInput: {
    flex: 1,
  },
  fieldLabel: {
    ...typography.label,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    alignItems: 'center',
  },
  colorCircle: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
  },
  colorSelected: {
    borderWidth: 3,
    borderColor: colors.white,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceElevated,
  },
  sectionTop: {
    marginTop: spacing.md,
  },
  daysBlock: {
    gap: spacing.sm,
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  dayCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayText: {
    ...typography.button,
    fontSize: 13,
    color: colors.textSecondary,
  },
  dayTextSelected: {
    color: colors.white,
  },
  stepperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepperLabel: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepperBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    ...typography.subtitle,
    color: colors.textPrimary,
    minWidth: 36,
    textAlign: 'center',
  },
  timesList: {
    gap: spacing.sm,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  timeRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timeLabel: {
    ...typography.body,
    color: colors.textPrimary,
  },
  timeValue: {
    ...typography.subtitle,
    color: colors.primary,
  },
  dateRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  dateButton: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  dateLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  dateValue: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLabel: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    marginRight: spacing.md,
  },
  stockInputsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flex1: {
    flex: 1,
  },
  previewCard: {
    marginTop: spacing.sm,
    gap: 4,
  },
  previewLabel: {
    ...typography.label,
    color: colors.primary,
  },
  previewText: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  footerButtons: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
  },
  pickerContainer: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  iosDoneBtn: {
    marginTop: spacing.sm,
  },
});
