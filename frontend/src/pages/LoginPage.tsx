import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function LoginPage(): JSX.Element {
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/orders" replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
    } catch {
      setError("No se pudo iniciar sesion. Verifica tus credenciales.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white">
      <form onSubmit={handleSubmit} className="w-full max-w-sm rounded-2xl bg-slate-900 p-6 shadow-xl">
        <h1 className="text-2xl font-bold">Gestion de Mantenimiento</h1>
        <label className="mt-6 block text-sm font-medium" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)}
          className="mt-2 min-h-11 w-full px-3 py-3" />
        <label className="mt-4 block text-sm font-medium" htmlFor="password">Contrasena</label>
        <div className="mt-2 flex min-h-11 w-full items-center rounded-lg bg-white text-slate-900">
          <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password"
            autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-l-lg px-3 py-3" />
          <button type="button" onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            aria-pressed={showPassword}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-r-lg"
            title={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
            {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-950 px-3 py-2 text-sm text-red-200">{error}</p>}
        <button disabled={submitting} className="mt-6 min-h-12 w-full rounded-lg bg-amber-400 px-4 py-3 font-bold text-slate-950 disabled:opacity-60">
          {submitting ? "Ingresando..." : "Ingresar"}
        </button>
      </form>
    </main>
  );
}
