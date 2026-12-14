import type { NextFunction, Request, Response } from "express";
import type { ZodType, ZodTypeDef } from "zod";
import { ZodError } from "zod";
import { ApiError } from "../utils/ApiError.js";

export function validateBody(schema: ZodType<unknown, ZodTypeDef, unknown>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    try {
      request.body = schema.parse(request.body) as unknown;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        throw new ApiError(400, error.errors.map((item) => item.message).join("; "));
      }
      throw error;
    }
  };
}

export function validateParams(schema: ZodType<unknown, ZodTypeDef, unknown>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    try {
      const parsedParams = schema.parse(request.params);
      Object.defineProperty(request, "params", {
        value: parsedParams,
        configurable: true,
        writable: true
      });
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        throw new ApiError(400, error.errors.map((item) => item.message).join("; "));
      }
      throw error;
    }
  };
}

export function validateQuery(schema: ZodType<unknown, ZodTypeDef, unknown>) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    try {
      const parsedQuery = schema.parse(request.query);
      Object.defineProperty(request, "query", {
        value: parsedQuery,
        configurable: true,
        writable: true
      });
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        throw new ApiError(400, error.errors.map((item) => item.message).join("; "));
      }
      throw error;
    }
  };
}
