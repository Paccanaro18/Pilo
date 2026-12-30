import { Canvas, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei/core/PerspectiveCamera";
import { useEffect, useMemo, useRef } from "react";
import { createPilo } from "./model";
import type { Mood } from "./states";

type Props = {
  mood: Mood;
  track: boolean;
  quality: string;
  onFail: () => void;
  onReady: () => void;
};
function Model({ mood, track, onReady, onFail, quality }: Props) {
  const model = useMemo(() => createPilo(), []);
  const { gl, invalidate } = useThree();
  const current = useRef(mood);
  useEffect(() => {
    current.current = mood;
  }, [mood]);
  useEffect(() => () => model.dispose(), [model]);
  useEffect(() => {
    const canvas = gl.domElement;
    let x = 0,
      y = 0,
      frame = 0,
      last = 0;
    const interval =
      1000 /
      (quality === "eco" ||
      (quality === "auto" && navigator.hardwareConcurrency <= 4) ||
      matchMedia("(pointer: coarse)").matches
        ? 30
        : 60);
    function point(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      x = Math.tanh((e.clientX - rect.left - rect.width / 2) / 250);
      y = Math.tanh((e.clientY - rect.top - rect.height / 2) / 250);
    }
    function tick(now: number) {
      if (now - last >= interval - 1) {
        model.pose(current.current, Math.min((now - last) / 1000, 0.065), x, y);
        last = now;
        invalidate();
      }
      frame = requestAnimationFrame(tick);
    }
    function resume() {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(tick);
    }
    resume();
    const ready = requestAnimationFrame(onReady);
    document.addEventListener("visibilitychange", resume);
    canvas.addEventListener("webglcontextlost", onFail);
    if (track) window.addEventListener("pointermove", point);
    return () => {
      cancelAnimationFrame(ready);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", point);
      document.removeEventListener("visibilitychange", resume);
      canvas.removeEventListener("webglcontextlost", onFail);
    };
  }, [model, gl, invalidate, track, quality, onReady, onFail]);
  return <primitive object={model.root} />;
}
export default function Scene(props: Props) {
  const eco = props.quality === "eco";
  return (
    <Canvas
      frameloop="demand"
      dpr={eco ? 1 : props.quality === "high" ? 2 : 1.5}
      gl={{ antialias: !eco, alpha: true, powerPreference: "low-power" }}
    >
      <PerspectiveCamera makeDefault position={[0, 0.19, 5]} fov={35} />
      <Model {...props} />
    </Canvas>
  );
}
