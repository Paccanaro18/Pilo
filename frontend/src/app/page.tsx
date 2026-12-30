import { Activity } from "lucide-react";
export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <Activity aria-hidden="true" className="size-9 text-primary" />
      <h1 className="text-3xl font-semibold tracking-tight">OpsPilot AI</h1>
      <p className="text-sm text-muted-foreground">
        Interface em desenvolvimento
      </p>
    </main>
  );
}
