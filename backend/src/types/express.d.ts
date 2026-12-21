import type { UserRole } from "../models/User.js";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        rol: UserRole;
        ownerJefeId: string;
      };
    }
  }
}

export {};
