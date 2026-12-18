import type { Db } from "./data.js";

export type Role = "teen" | "parent" | "coach";
export const ROLES: Role[] = ["teen", "parent", "coach"];

export interface Caller {
  id: string;
  role: Role;
}

export type ErrorCode = "forbidden" | "not_found" | "invalid_request" | "needs_clarification";

export class ToolError extends Error {
  constructor(public code: ErrorCode, message: string) {
    super(message);
  }
}

export const safe = (v: unknown): string => String(v).replace(/[^A-Za-z0-9_.\- ]/g, "?").slice(0, 24);

export const isBlank = (s: string): boolean => !/[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(s);

export interface ToolContext {
  caller: Caller;
  args: Record<string, any>;
  db: Db;
  now: number;
  studentId: string;
}

export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  subject?: (ctx: Omit<ToolContext, "studentId">) => string;
  run: (ctx: ToolContext) => unknown;
}
