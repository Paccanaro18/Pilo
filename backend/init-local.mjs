import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

// Cria apenas segredos locais. Nunca substitui configurações existentes.
const keys = ["DB_PASSWORD", "CACHE_PASSWORD", "MQ_PASSWORD", "MFA_KEY", "CONNECTOR_KEY", "LAB_ADMIN"];
const env = keys.map((key) => key + "=" + randomBytes(32).toString("hex")).join("\n");
writeFileSync(new URL("../.env", import.meta.url), env + "\n", { flag: "wx", mode: 0o600 });
