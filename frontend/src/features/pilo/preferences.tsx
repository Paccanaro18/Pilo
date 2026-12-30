import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Check } from "lucide-react";

export const usePreferences = create(
  persist(
    () => ({ three: true, animate: true, track: true, quality: "auto" }),
    { name: "pilo-appearance" },
  ),
);
export function Preferences() {
  const prefs = usePreferences();
  return (
    <>
      <h3>Aparência do Pilo</h3>
      {(["three", "animate", "track"] as const).map((key) => (
        <button
          key={key}
          role="switch"
          aria-checked={prefs[key]}
          onClick={() => usePreferences.setState({ [key]: !prefs[key] })}
        >
          {
            {
              three: "Personagem 3D",
              animate: "Animações",
              track: "Acompanhar cursor",
            }[key]
          }
          {prefs[key] && <Check />}
        </button>
      ))}
      <label>
        Qualidade gráfica
        <select
          value={prefs.quality}
          onChange={(e) => usePreferences.setState({ quality: e.target.value })}
        >
          <option value="auto">Automática</option>
          <option value="eco">Econômica</option>
          <option value="high">Alta</option>
        </select>
      </label>
    </>
  );
}
