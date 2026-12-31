"use client";
import { useState, type ReactNode } from "react";
export type Org = { id: string; name: string; role: string };
export type User = {
  name: string;
  email: string;
  mfa: boolean;
  id: string;
  preferences: string;
};
export type Session = { csrf: string; user?: User; organizations?: Org[] };
export type Chat = {
  updated: string;
  id: string;
  title: string;
  archived: boolean;
  favorite: boolean;
};
export type Space = {
  provider: string;
  suspended: boolean;
  environments: {
    id: string;
    name: string;
    permissions: string;
    dual: boolean;
  }[];
  members?: { account: string; role: string; email: string; scope: string }[];
  events?: {
    actor: string;
    env: string;
    target: string;
    operation: string;
    result: string;
    created: string;
    trace: string;
  }[];
  chats?: Chat[];
  incidents?: {
    id: string;
    title: string;
    created: string;
    evidence: string;
    status: string;
  }[];
  proposals?: {
    id: string;
    action: string;
    resource: string;
    parameters: string;
    expired: boolean;
    votes: number;
    status: string;
    author: string;
  }[];
};
export const roles: Record<string, string> = {
  OWNER: "Proprietário",
  ADMIN: "Administrador",
  SRE: "SRE",
  DEVELOPER: "Desenvolvedor",
  VIEWER: "Leitor",
};
export const ops: Record<string, string> = {
  RESTART: "Reiniciar pods",
  ROLLBACK: "Rollback",
  SCALE: "Alterar réplicas",
  CONFIG: "Modificar configurações",
};
export const rights: Record<string, string> = {
  DASHBOARDS: "Consultar painéis do Grafana",
  OTEL: "Consultar OpenTelemetry",
  CONTAINERS: "Consultar métricas de contêineres",
  METRICS: "Consultar métricas",
  LOGS: "Consultar logs",
  TRACES: "Consultar traces",
  KUBERNETES: "Consultar eventos",
  DETECT: "Detectar anomalias",
  INVESTIGATE: "Investigar incidentes",
  AI_CHAT: "Permitir consultas à IA para membros deste ambiente",
  SUGGEST: "Sugerir correções",
  ...ops,
  APPROVE_SRE: "Permitir aprovação por SRE",
};
export const time = (d: string) => new Date(d).toLocaleString("pt-BR");
let token = "";
export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("auth/")) location.reload();
    let error;
    try {
      error = JSON.parse(text).message;
    } catch {}
    throw Error(
      error || "Não foi possível concluir. Verifique o acesso e os dados.",
    );
  }
  return (text ? JSON.parse(text) : undefined) as T;
}
export async function identify() {
  const session = await api<Session>("session");
  token = session.csrf;
  return session;
}
export function Form({
  submit,
  children,
  disabled,
  label,
}: {
  submit: (x: Record<string, string>, form: FormData) => Promise<void>;
  disabled?: boolean;
  children?: ReactNode;
  label: string;
}) {
  const [busy, set] = useState(false),
    [error, warn] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const el = e.currentTarget,
          values = new FormData(el, (e.nativeEvent as SubmitEvent).submitter);
        warn("");
        set(true);
        try {
          await submit(
            Object.fromEntries(values) as Record<string, string>,
            values,
          );
          el.reset();
        } catch (error) {
          warn((error as Error).message);
        } finally {
          set(false);
        }
      }}
    >
      {children}
      {error && <p role="alert">{error}</p>}
      <button className="solid" disabled={busy || disabled}>
        {busy ? "Aguarde…" : label}
      </button>
    </form>
  );
}
export function field(
  name: string,
  title: string,
  type = "text",
  required = true,
) {
  return (
    <label>
      {title}
      <input
        type={type}
        name={name}
        required={required}
        maxLength={type === "password" ? 128 : 200}
        minLength={type === "password" ? 12 : undefined}
      />
    </label>
  );
}
