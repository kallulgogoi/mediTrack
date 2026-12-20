import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(50, 'Name must be under 50 characters'),
    email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
    password: z
      .string()
      .min(6, 'Password must be at least 6 characters')
      .max(128, 'Password is too long'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type RegisterFormValues = z.infer<typeof registerSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const medicineFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Medicine name is required')
      .max(120, 'Name must be under 120 characters'),
    dosage: z
      .string()
      .trim()
      .min(1, 'Dosage is required')
      .refine((val) => !Number.isNaN(Number(val)) && Number(val) > 0, {
        message: 'Dosage must be greater than 0',
      }),
    unit: z.enum(['mg', 'ml', 'tablet', 'capsule', 'drop', 'puff', 'other']),
    form: z.enum([
      'tablet',
      'capsule',
      'liquid',
      'drops',
      'inhaler',
      'injection',
      'cream',
      'other',
    ]),
    color: z.string().min(1),
    icon: z.string().min(1),
    notes: z.string().max(500, 'Notes must be under 500 characters'),
    instructions: z.enum(['before food', 'after food', 'with food', 'anytime']),
    scheduleType: z.enum(['daily', 'weekdays', 'everyNDays', 'weekly']),
    daysOfWeek: z.array(z.number().int().min(0).max(6)),
    intervalDays: z.number().int().min(1).max(365),
    times: z
      .array(
        z.object({
          id: z.string(),
          time: z.string().regex(/^\d{2}:\d{2}$/, 'Invalid time format'),
        })
      )
      .min(1, 'At least one dose time is required')
      .max(8, 'Maximum 8 doses per day'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid start date'),
    hasEndDate: z.boolean(),
    endDate: z.string(),
    trackStock: z.boolean(),
    stockRemaining: z.string(),
    refillThreshold: z.string(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.scheduleType === 'weekdays' || data.scheduleType === 'weekly') &&
      data.daysOfWeek.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['daysOfWeek'],
        message: 'Select at least one day of the week',
      });
    }

    const timeSet = new Set(data.times.map((t) => t.time));
    if (timeSet.size !== data.times.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['times'],
        message: 'Duplicate dose times are not allowed',
      });
    }

    if (data.hasEndDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data.endDate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endDate'],
          message: 'Select a valid end date',
        });
      } else if (data.endDate <= data.startDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endDate'],
          message: 'End date must be after start date',
        });
      }
    }

    if (data.trackStock) {
      const rem = Number(data.stockRemaining);
      const thr = Number(data.refillThreshold);
      if (data.stockRemaining.trim() === '' || Number.isNaN(rem) || rem < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['stockRemaining'],
          message: 'Enter a valid quantity (0 or more)',
        });
      }
      if (data.refillThreshold.trim() === '' || Number.isNaN(thr) || thr < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['refillThreshold'],
          message: 'Enter a valid threshold (0 or more)',
        });
      }
    }
  });

export type MedicineFormValues = z.infer<typeof medicineFormSchema>;
