import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import axios from "axios";
import { createUser, getUsers, type ManagedUserRole } from "../api/users";

function getCreateErrorMessage(error: unknown): string {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status === 400) return "Revisa los datos: el correo o la contrasena no cumplen el formato requerido.";
  if (status === 403) return "No tienes permiso para crear usuarios. Solo un JEFE puede hacerlo.";
  if (status === 409) return "Ya existe un usuario registrado con ese correo.";
  return "No se pudo crear el usuario. Intenta nuevamente.";
}

export function UsersPage(): JSX.Element {
  const queryClient = useQueryClient();
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rol, setRol] = useState<ManagedUserRole>("TECNICO");
  const [success, setSuccess] = useState("");

  const usersQuery = useQuery({ queryKey: ["users"], queryFn: getUsers });
  const createMutation = useMutation({
    mutationFn: createUser,
    onSuccess: async (created) => {
      setSuccess(`Se creo el usuario ${created.nombre}.`);
      setNombre("");
      setEmail("");
      setPassword("");
      setRol("TECNICO");
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    }
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSuccess("");
    createMutation.mutate({
      nombre: nombre.trim(),
      email: email.trim().toLowerCase(),
      password: password.trim(),
      rol
    });
  }

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-xl font-bold">Gestion de usuarios</h1>
        <p className="mt-1 text-sm text-slate-600">Crea tecnicos y supervisores para tu equipo.</p>
      </header>

      <form onSubmit={handleSubmit} className="grid gap-4 rounded-xl bg-white p-4 shadow-sm sm:max-w-2xl sm:p-6">
        <label className="grid gap-2 text-sm font-medium" htmlFor="user-name">
          Nombre
          <input id="user-name" required maxLength={120} value={nombre} onChange={(event) => setNombre(event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3" />
        </label>
        <label className="grid gap-2 text-sm font-medium" htmlFor="user-email">
          Correo
          <input id="user-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 px-3" />
        </label>
        <label className="grid gap-2 text-sm font-medium" htmlFor="user-password">
          Contrasena (minimo 8 caracteres)
          <div className="flex min-h-11 items-center rounded-lg border border-slate-300">
            <input id="user-password" type={showPassword ? "text" : "password"} autoComplete="new-password"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={8} maxLength={128}
              value={password} onChange={(event) => setPassword(event.target.value)}
              className="min-h-11 min-w-0 flex-1 rounded-l-lg px-3" />
            <button type="button" onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              aria-pressed={showPassword}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-r-lg"
              title={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
              {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </button>
          </div>
        </label>
        <label className="grid gap-2 text-sm font-medium" htmlFor="user-role">
          Rol
          <select id="user-role" value={rol} onChange={(event) => setRol(event.target.value as ManagedUserRole)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3">
            <option value="TECNICO">Tecnico</option>
            <option value="SUPERVISOR">Supervisor</option>
          </select>
        </label>
        {createMutation.isError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{getCreateErrorMessage(createMutation.error)}</p>}
        {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
        <button type="submit" disabled={createMutation.isPending}
          className="min-h-12 rounded-lg bg-slate-900 px-4 font-bold text-white disabled:opacity-60">
          {createMutation.isPending ? "Creando..." : "Crear usuario"}
        </button>
      </form>

      <section aria-labelledby="team-users-heading" className="rounded-xl bg-white p-4 shadow-sm sm:p-6">
        <h2 id="team-users-heading" className="mb-3 font-bold">Equipo</h2>
        {usersQuery.isLoading && <p role="status">Cargando usuarios...</p>}
        {usersQuery.isError && <p role="alert" className="text-sm text-red-700">No se pudo cargar el equipo.</p>}
        {usersQuery.isSuccess && usersQuery.data.length === 0 && (
          <p className="rounded-lg border border-dashed p-5 text-center text-sm text-slate-500">Todavia no hay usuarios en tu equipo.</p>
        )}
        {usersQuery.isSuccess && usersQuery.data.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {usersQuery.data.map((user) => (
              <li key={user._id} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="font-medium">{user.nombre}<span className="block text-sm font-normal text-slate-600">{user.email}</span></span>
                <span className="self-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{user.rol}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
