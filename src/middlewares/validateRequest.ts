import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

const validateRequest = (schema: z.ZodTypeAny) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const parsed = (await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
        cookies: req.cookies,
      })) as { body?: unknown; query?: unknown; params?: unknown };

      if (parsed) {
        if (parsed.body !== undefined) req.body = parsed.body;
        if (parsed.query !== undefined) req.query = parsed.query as typeof req.query;
        if (parsed.params !== undefined) req.params = parsed.params as typeof req.params;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};

export default validateRequest;
