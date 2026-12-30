import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useReducedMotion } from "motion/react";
import { labels, type Mood } from "../pilo/states";
import { usePreferences } from "../pilo/preferences";
const Scene = dynamic(() => import("../pilo/scene"), { ssr: false });
class Boundary extends Component<{ children: ReactNode; fail: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.fail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Pilo({
  activity,
  typing,
  reduced,
}: {
  activity: Mood;
  typing: boolean;
  reduced: boolean;
}) {
  const { three, animate, track, quality } = usePreferences();
  const system = useReducedMotion();
  const [supported, setSupported] = useState(false);
  const [ready, setReady] = useState(false);
  const [sleep, setSleep] = useState(false);
  const [greet, setGreet] = useState(false);
  const fail = useCallback(() => {
    setSupported(false);
    setReady(false);
  }, []);
  const loaded = useCallback(() => setReady(true), []);
  useEffect(() => {
    const probe = document.createElement("canvas").getContext("webgl2");
    if (probe) {
      probe.getExtension("WEBGL_lose_context")?.loseContext();
      queueMicrotask(() => setSupported(true));
    }
    let timeout: number;
    function wake() {
      setSleep(false);
      clearTimeout(timeout);
      timeout = window.setTimeout(() => setSleep(true), 120000);
    }
    const events = ["pointerdown", "pointermove", "keydown", "focus"];
    events.forEach((x) => window.addEventListener(x, wake));
    timeout = window.setTimeout(() => setSleep(true), 120000);
    return () => {
      clearTimeout(timeout);
      events.forEach((x) => window.removeEventListener(x, wake));
    };
  }, []);
  useEffect(() => {
    if (greet) {
      const id = setTimeout(() => setGreet(false), 1150);
      return () => clearTimeout(id);
    }
  }, [greet]);
  const motion = animate && !system && !reduced;
  const show = three && supported && motion;
  const mood =
    activity !== "idle"
      ? activity
      : greet
        ? "success"
        : sleep
          ? "sleeping"
          : typing
            ? "listening"
            : "idle";
  return (
    <div className="identity">
      <button
        type="button"
        aria-label="Cumprimentar Pilo"
        className={"pilo avatar-stage" + (motion ? "" : " still")}
        onClick={() => setGreet(true)}
      >
        {show && (
          <div className="render" aria-hidden="true">
            <Boundary fail={fail}>
              <Scene
                quality={quality}
                mood={mood}
                track={track}
                onReady={loaded}
                onFail={fail}
              />
            </Boundary>
          </div>
        )}
        {(!show || !ready) && (
          <svg aria-hidden="true" className="body" viewBox="0 0 144 110">
            <path
              fill="#f2efe6"
              d="M9 64C4 41 22 23 44 24C56 -3 95 -3 104 27C127 26 139 45 136 65C147 89 126 101 108 94C88 111 56 111 34 93C9 102 -6 82 9 64Z"
            />
            <ellipse cx="51" cy="65" rx="6" ry="10" />
            <ellipse cx="92" cy="65" rx="6" ry="10" />
          </svg>
        )}
      </button>
      <span className="name" role="status">
        <b />
        {greet && activity === "idle" ? "Olá!" : labels[mood]}
      </span>
    </div>
  );
}
