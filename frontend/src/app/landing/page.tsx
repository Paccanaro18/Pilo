"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronDown,
  Cpu,
  Database,
  GitBranch,
  Layers,
  MemoryStick,
  Rocket,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { Pilo } from "@/features/chat/pilo";
import { cases, metrics, services, units, number } from "@/features/demo/data";
import styles from "./landing.module.css";

const icons = [Rocket, MemoryStick, Cpu, Database, Layers, GitBranch];
const questions = [
  [
    "Preciso criar uma conta para experimentar?",
    "Não. Abra a demonstração, escolha um incidente no botão Demonstração e acompanhe a investigação. Você pode reiniciar o cenário quando quiser.",
  ],
  [
    "Os dados são da minha infraestrutura?",
    "A demonstração usa serviços fictícios, dados sintéticos e respostas predefinidas. Ela não pede credenciais de nuvem nem se conecta aos seus ambientes.",
  ],
  [
    "O que acontece quando aprovo uma correção?",
    "Na demonstração, o Pilo simula a operação e mostra a recuperação. Se você recusar, o cenário mantém o problema em aberto. Nenhum comando é enviado para serviços reais.",
  ],
  [
    "Posso guardar os resultados?",
    "Sim. Ao concluir uma simulação, abra o relatório final e selecione Exportar Markdown para baixar a linha do tempo, as evidências e as recomendações.",
  ],
];

function Signal() {
  return (
    <svg
      className={styles.signal}
      aria-hidden
      viewBox="0 0 1440 410"
      preserveAspectRatio="none"
    >
      {Array.from({ length: 34 }, (_, i) => (
        <path
          key={i}
          fill="none"
          stroke="currentColor"
          strokeWidth=".7"
          d={`M-40 ${132 + i * 6} C300 ${485 - i * 5}, 464 ${180 + i * 5}, 714 ${247 + i * 2} S1140 ${311 - i * 14}, 1480 ${48 + i * 8}`}
        />
      ))}
    </svg>
  );
}

function Sparkline({ recovered }: { recovered: boolean }) {
  return (
    <svg aria-hidden className={styles.sparkline} viewBox="0 0 142 52">
      <path
        d="M0 46H142M0 25H142M0 4H142"
        stroke="#ffffff18"
        strokeDasharray="2 3"
      />
      <path
        fill="none"
        stroke="white"
        strokeWidth="1.7"
        strokeLinejoin="round"
        d={
          recovered
            ? "M0 10L7 7 13 15 22 11 29 15 35 7 41 19 46 15 53 27 58 23 65 40 77 44 83 41 93 45 104 42 113 44 120 40 129 44 138 43"
            : "M0 45L9 44 14 46 24 43 32 45 39 40 45 45 55 43 62 45 69 39 76 42 82 28 88 31 94 14 101 22 108 12 114 16 121 6 127 12 138 6"
        }
      />
      <circle fill="white" cx="138" cy={recovered ? 43 : 6} r="3.5" />
    </svg>
  );
}

function Preview() {
  const [step, setStep] = useState<
    "alert" | "review" | "recovered" | "declined"
  >("alert");
  const review = step === "review";
  const recovered = step === "recovered";
  const alert = step === "alert";
  return (
    <div className={styles.preview}>
      <Pilo
        activity={
          review
            ? "approval"
            : recovered
              ? "success"
              : alert
                ? "idle"
                : "warning"
        }
        typing={false}
        reduced={false}
      />
      <div
        className={styles.bubble}
        aria-label="Exemplo interativo do incidente"
      >
        <div className={styles.meta}>
          <Activity /> api-gateway <span>Simulação</span>
        </div>
        <div key={step} className={styles.result} aria-live="polite">
          {review ? (
            <>
              <strong>Voltar para a versão 2.4.0?</strong>
              <p>
                O limite de conexões caiu de 80 para 12. O rollback substituiria
                seis pods.
              </p>
            </>
          ) : (
            <>
              <div className={styles.kpi}>
                <div>
                  Taxa de erros<strong>{recovered ? "0,2%" : "18,7%"}</strong>
                </div>
                <Sparkline recovered={recovered} />
              </div>
              <p>
                {alert
                  ? "Os erros aumentaram após o último deploy."
                  : recovered
                    ? "Serviço recuperado após o rollback."
                    : "Correção recusada. O incidente segue aberto."}
              </p>
            </>
          )}
        </div>
        <div className={styles.choices}>
          {alert ? (
            <button onClick={() => setStep("review")}>
              Investigar agora <ArrowRight />
            </button>
          ) : review ? (
            <>
              <button onClick={() => setStep("recovered")}>
                <Check />
                Simular rollback
              </button>
              <button onClick={() => setStep("declined")}>
                <X />
                Recusar
              </button>
            </>
          ) : (
            <button onClick={() => setStep("alert")}>
              <RotateCcw />
              Repetir simulação
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Scenarios() {
  const [selected, pick] = useState(0);
  const item = cases[selected];
  return (
    <section
      className={styles.block}
      id="cenarios"
      aria-labelledby="list-title"
    >
      <h2 id="list-title">Seis incidentes para investigar.</h2>
      <div className={styles.explorer}>
        <div className={styles.menu} role="group" aria-label="Escolher cenário">
          {cases.map(({ title }, i) => {
            const Icon = icons[i];
            return (
              <button
                key={title}
                aria-pressed={selected === i}
                onClick={() => pick(i)}
              >
                <Icon />
                {title}
                <ArrowRight />
              </button>
            );
          })}
        </div>
        <div aria-live="polite" className={styles.details}>
          <div className={styles.result} key={item.title}>
            <div className={styles.meta}>
              <Activity />
              {services[item.service]}
              <span>Simulação</span>
            </div>
            <h3>
              {metrics[item.metric]}
              <strong>
                {number(item.normal)} → {number(item.peak)} {units[item.metric]}
              </strong>
            </h3>
            <p>{item.cause}</p>
            <div className={styles.decision}>
              <ShieldCheck />
              <div>
                <strong>{item.action}</strong>
                <p>Risco · {item.risk}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className={styles.note}>
        Na demonstração, você revisa cada proposta, aprova ou recusa a correção
        e pode exportar o relatório da recuperação.
      </p>
    </section>
  );
}

export default function Landing() {
  return (
    <main className={styles.landing}>
      <div className={styles.intro}>
        <Signal />
        <header className={styles.header}>
          <div className={styles.logo}>
            <AudioLines />
            OpsPilot AI
          </div>
          <div className={styles.links}>
            <a href="#cenarios">Cenários</a>
            <a href="#duvidas">Perguntas frequentes</a>
          </div>
          <Link className={styles.login} href="/conta">
            Entrar <ArrowUpRight />
          </Link>
        </header>
        <div className={styles.hero}>
          <div className={styles.pitch}>
            <h1>
              Sua infraestrutura
              <br />
              <span>em uma conversa.</span>
            </h1>
            <p>
              Conheça o Pilo. Investigue incidentes, compare métricas e decida
              quais correções aprovar em um ambiente simulado.
            </p>
            <div className={styles.ctas}>
              <Link className={styles.cta} href="/demo">
                Explorar demonstração <ArrowRight />
              </Link>
              <a href="#cenarios">
                Ver cenários <ArrowDown />
              </a>
            </div>
          </div>
          <Preview />
        </div>
      </div>
      <Scenarios />
      <section
        id="duvidas"
        aria-labelledby="faq-title"
        className={styles.block}
      >
        <h2 id="faq-title">Perguntas frequentes</h2>
        {questions.map(([question, answer]) => (
          <details className={styles.faq} key={question}>
            <summary>
              {question}
              <ChevronDown />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <footer className={styles.bottom}>
        <div className={styles.logo}>
          <AudioLines />
          OpsPilot AI
        </div>
        <Link href="/demo">
          Abrir demonstração <ArrowUpRight />
        </Link>
      </footer>
    </main>
  );
}
