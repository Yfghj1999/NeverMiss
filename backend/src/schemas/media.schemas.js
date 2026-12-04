import { z } from 'zod';

export const searchSchema = z.object({
    q: z.string().trim().min(1, 'paramètre q requis').max(100),
});
