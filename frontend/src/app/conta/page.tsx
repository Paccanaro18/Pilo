"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { AudioLines, LogOut } from "lucide-react";
import { Pilo } from "@/features/chat/pilo";
import { Preferences, usePreferences } from "@/features/pilo/preferences";
import {
  api,
  identify,
  Form,
  field,
  time,
  type Session,
  type User,
} from "./client";
import Workspace from "./workspace";
import "./account.css";
const names: Record<string, string> = {
  login: "Entrar",
  signup: "Criar conta",
  forgot: "Recuperar senha",
  reset: "Redefinir senha",
  verify: "Confirmar e-mail",
};
export default function AccountPage() {
  const [session, load] = useState<Session>(),
    [mode, change] = useState("login"),
    [link, setLink] = useState(""),
    [invite, setInvite] = useState(""),
    [notice, notify] = useState("");
  useEffect(() => {
    const hash = new URLSearchParams(location.hash.slice(1));
    async function init() {
      const s = await identify();
      if (hash.has("invite")) setInvite(hash.get("invite") || "");
      for (const key of ["verify", "reset"])
        if (hash.has(key)) {
          change(key);
          setLink(hash.get(key) || "");
        }
      load(s);
    }
    void init().catch(() =>
      notify("Servidor indisponível. Verifique os serviços do OpsPilot."),
    );
  }, []);
  async function reload() {
    load(await identify());
  }
  const logged = session?.user && mode !== "reset" && mode !== "verify";
  return (
    <main className="account">
      <header>
        <a href="/conta" className="brand">
          <AudioLines />
          OpsPilot AI
        </a>
        <Link href="/demo">Demonstração</Link>
        {logged && (
          <button
            onClick={async () => {
              await api("logout", {});
              location.reload();
            }}
          >
            <LogOut />
            Sair
          </button>
        )}
      </header>
      {notice && (
        <p role="status" onClick={() => notify("")}>
          {notice}
        </p>
      )}
      {session && !logged && (
        <section className="access">
          <Pilo activity="idle" typing={false} reduced={false} />
          <h1>{names[mode]}</h1>
          {invite && <p>Entre com o endereço que recebeu o convite.</p>}
          <Form
            key={mode}
            label={names[mode]}
            submit={async (values) => {
              await api(
                "auth/" + mode,
                link ? { ...values, token: link } : values,
              );
              if (mode === "login") {
                notify("");
                await reload();
                return;
              }
              if (link) {
                history.replaceState(null, "", "/conta");
                setLink("");
                await reload();
              }
              notify(
                mode === "verify"
                  ? "E-mail confirmado."
                  : mode === "reset"
                    ? "Senha atualizada."
                    : "Se o endereço estiver habilitado, você receberá um link por e-mail.",
              );
              change("login");
            }}
          >
            {mode === "signup" && field("name", "Nome")}
            {["login", "signup", "forgot"].includes(mode) &&
              field("email", "E-mail", "email")}
            {["login", "signup", "reset"].includes(mode) &&
              field("password", "Senha · mínimo de 12 caracteres", "password")}
            {mode === "login" &&
              field("code", "Código do autenticador, se ativo", "text", false)}
          </Form>
          {["login", "signup", "forgot"]
            .filter((k) => k !== mode)
            .map((k) => (
              <button
                key={k}
                onClick={() => {
                  change(k);
                  setLink("");
                  notify("");
                }}
              >
                {names[k]}
              </button>
            ))}
        </section>
      )}
      {logged && session.user && (
        <>
          {invite && (
            <Form
              label="Aceitar convite"
              submit={async () => {
                await api("accept", { token: invite });
                setInvite("");
                history.replaceState(null, "", "/conta");
                await reload();
              }}
            />
          )}
          <Workspace
            user={session.user}
            orgs={session.organizations ?? []}
            reload={reload}
            notify={notify}
            security={
              <Security user={session.user} reload={reload} notify={notify} />
            }
          />
        </>
      )}
    </main>
  );
}
function Security({
  user,
  reload,
  notify,
}: {
  user: User;
  reload: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [secret, set] = useState(""),
    [sessions, list] = useState<{ current: boolean; time: string }[]>([]);
  const [events, setEvents] = useState<
    { created: string; operation: string; result: string }[]
  >([]);
  const update = async () => {
    list(await api("sessions"));
    setEvents(await api("account-events"));
  };
  useEffect(() => {
    void api<typeof sessions>("sessions").then(list);
    void api<typeof events>("account-events").then(setEvents);
  }, []);
  return (
    <>
      <h1>Perfil e segurança</h1>
      <p>{user.email}</p>
      <Form
        label="Salvar perfil"
        submit={async (x) => {
          await api("profile", {
            ...x,
            preferences: JSON.stringify(usePreferences.getState()),
          });
          await reload();
          notify("Preferências salvas.");
        }}
      >
        <label>
          Nome
          <input name="name" defaultValue={user.name} required maxLength={70} />
        </label>
        <Preferences />
      </Form>
      <h2>Autenticação em duas etapas</h2>
      {!secret && !user.mfa && (
        <button
          onClick={async () =>
            set((await api<{ secret: string }>("mfa/setup", {})).secret)
          }
        >
          Configurar autenticador
        </button>
      )}
      {secret && (
        <p>
          Adicione esta chave ao seu autenticador no modo TOTP em até cinco
          minutos.
          <br />
          <code>{secret}</code>
        </p>
      )}
      {(secret || user.mfa) && (
        <Form
          label={user.mfa ? "Desativar MFA" : "Ativar MFA"}
          submit={async (x) => {
            await api("mfa", x);
            set("");
            await reload();
            await update();
          }}
        >
          {field("password", "Senha", "password")}
          {field("code", "Código do autenticador")}
        </Form>
      )}
      <h2>Sessões</h2>
      {sessions.map((s, i) => (
        <p key={i}>
          {s.current ? "Este dispositivo" : "Outra sessão"} · {time(s.time)}
        </p>
      ))}
      <button
        onClick={async () => {
          await api("revoke", {});
          await update();
          notify("Outras sessões encerradas.");
        }}
      >
        Encerrar outras sessões
      </button>
      <button
        onClick={async () => {
          await api("auth/forgot", { email: user.email });
          notify("Verifique seu e-mail para redefinir a senha.");
        }}
      >
        Redefinir senha por e-mail
      </button>
      <h2>Atividade da conta</h2>
      {events.map((e, i) => (
        <p key={i}>
          {time(e.created)} · {e.operation} · {e.result}
        </p>
      ))}
    </>
  );
}
