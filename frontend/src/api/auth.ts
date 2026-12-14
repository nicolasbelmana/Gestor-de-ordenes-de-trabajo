import { api } from "./client";
import type { AuthUserContract } from "../types/contracts";

export interface LoginResponse {
  token: string;
  user: AuthUserContract;
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const response = await api.post<LoginResponse>("/auth/login", { email, password });
  return response.data;
}

export async function getCurrentUser(): Promise<AuthUserContract> {
  const response = await api.get<AuthUserContract>("/auth/me");
  return response.data;
}
