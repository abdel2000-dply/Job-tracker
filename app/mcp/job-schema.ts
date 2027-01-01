import {z} from 'zod';
export const arrangements = ['Remote', 'Hybrid', 'On-site', 'Unconfirmed'] as const;
export const authorizations = ['Unconfirmed', 'Remote contractor possible', 'Sponsorship offered', 'Sponsorship needed', 'Existing authorization required', 'Already authorized', 'Not applicable'] as const;
const short = z.string().trim().min(1).max(250);
export const coverLetter = z.string().trim().min(1).max(10000);
const jobSchema = z.object({
  company: short,
  role: short,
  source: z.string().url().max(2000).refine(value => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
    } catch { return false; }
  }, 'Provide an HTTP(S) job listing URL without credentials.'),
  location: z.string().trim().max(250).optional(),
  region: z.enum(['Morocco', 'Europe', 'Switzerland', 'Other / Worldwide']).optional(),
  workMode: z.enum(arrangements).optional(),
  authorization: z.enum(authorizations).optional(),
  authNotes: z.string().max(4000).optional(),
  compensationNotes: z.string().max(2000).optional(),
  amount: z.number().nonnegative().finite().max(1000000000).optional(),
  currency: z.enum(['EUR', 'USD', 'MAD', 'CHF', 'GBP', 'CAD', 'AED']).optional(),
  period: z.enum(['year', 'month', 'hour']).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  fit: z.number().int().min(1).max(5).optional(),
  notes: z.string().max(12000).optional(),
  nextAction: z.string().trim().max(1000).optional(),
  coverLetter: coverLetter.optional(),
}).strict().superRefine((job, ctx) => {
  if (job.amount !== undefined && (!job.currency || !job.period)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'An amount needs both currency and period.' });
  }
});
export const addSchema = z.object({ jobs: z.array(jobSchema).min(1).max(20) }).strict();

export type JobBatch = z.infer<typeof addSchema>;
