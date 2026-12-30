export const labels = {
  idle: "Pilo",
  listening: "Prestando atenção",
  thinking: "Pensando…",
  investigating: "Investigando…",
  success: "Tudo certo",
  warning: "Atenção",
  critical: "Alerta crítico",
  sleeping: "Em repouso",
  approval: "Aguardando aprovação",
};
export type Mood = keyof typeof labels;
