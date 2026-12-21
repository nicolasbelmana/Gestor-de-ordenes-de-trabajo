import { api } from "./client";
import type { UserOptionContract } from "../types/contracts";

export type ManagedUserRole = "TECNICO" | "SUPERVISOR";

export interface CreateUserInput {
  nombre: string;
  email: string;
  password: string;
  rol: ManagedUserRole;
}

export interface CreatedUserContract {
  id: string;
  nombre: string;
  email: string;
  rol: ManagedUserRole;
  activo: boolean;
}

export async function getUsers(): Promise<UserOptionContract[]> {
  const response = await api.get<{ items: UserOptionContract[] }>("/users");
  return response.data.items;
}

export async function createUser(input: CreateUserInput): Promise<CreatedUserContract> {
  const response = await api.post<CreatedUserContract>("/users", input);
  return response.data;
}
