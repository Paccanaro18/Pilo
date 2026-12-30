import * as T from "three";
import type { Mood } from "./states";

// Each lobe has a center and three radii. Blend the seams into one surface.
const lobes = [
  [0, -0.21, 0.79, 0.61, 0.73],
  [0.03, 0.35, 0.565, 0.59, 0.49],
  [-0.585, 0.11, 0.505, 0.5, 0.41],
  [0.62, 0.075, 0.51, 0.485, 0.39],
  [-0.84, -0.29, 0.35, 0.33, 0.34],
  [0.82, -0.27, 0.34, 0.35, 0.33],
];
function field(x: number, y: number, z: number) {
  let distance = 10;
  for (const [u, v, w, h, t] of lobes) {
    const l =
        (Math.sqrt(((x - u) / w) ** 2 + ((y - v) / h) ** 2 + (z / t) ** 2) -
          1) *
        t,
      k = 0.098;
    distance =
      Math.min(l, distance) -
      Math.max(k - Math.abs(l - distance), 0) ** 2 / (4 * k);
  }
  return distance;
}
function cloudGeometry() {
  const shell = new T.SphereGeometry(1, 112, 80),
    p = shell.attributes.position;
  // Find the cloud boundary along each radial direction once at creation.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    let lo = 0,
      hi = 1.4;
    for (let n = 0; n < 15; n++) {
      const v = (lo + hi) / 2;
      if (field(x * v, y * v, z * v) > 0) hi = v;
      else lo = v;
    }
    p.setXYZ(i, x * lo, y * lo, z * lo);
  }
  shell.computeVertexNormals();
  return shell;
}
export function createPilo() {
  const root = new T.Group();
  const body = new T.Mesh(
    cloudGeometry(),
    new T.MeshPhysicalMaterial({
      color: "#f2efe6",
      roughness: 0.7,
      sheen: 0.74,
      sheenColor: 0xffffff,
      sheenRoughness: 0.62,
    }),
  );
  root.add(body);
  const ink = new T.MeshStandardMaterial({ color: 0x080808, roughness: 0.79 });
  const sphere = new T.SphereGeometry(1, 32, 20);
  const arc = new T.TorusGeometry(0.103, 0.025, 12, 32, Math.PI);
  const eyes = [-1, 1].map((side) => {
    const pivot = new T.Group(),
      eye = new T.Mesh(sphere, ink),
      smile = new T.Mesh(arc, ink);
    pivot.rotation.y = side * 0.43;
    pivot.add(eye, smile);
    body.add(pivot);
    return { pivot, side, eye, smile };
  });
  function light(x: number, y: number, z: number, intensity: number) {
    const source = new T.DirectionalLight(0xffffff, intensity);
    source.position.set(x, y, z);
    root.add(source);
  }
  light(-3, 5, 3, 1.54);
  light(-3, 3, -3, 2.4);
  light(4, 2, -2, 1.1);
  root.add(new T.HemisphereLight(0xffffff, 0xeaeaea, 1.48));
  let previous: Mood = "idle",
    age = 0,
    time = 0;
  function pose(mood: Mood, delta: number, lookX = 0, lookY = 0) {
    if (previous !== mood) {
      age = 0;
      previous = mood;
    }
    age += delta;
    time += delta;
    const mix = (a: number, b: number) => T.MathUtils.damp(a, b, 10, delta);
    const sleep = mood === "sleeping",
      listen = mood === "listening",
      scan = mood === "investigating",
      think = mood === "thinking",
      alert = mood === "critical",
      happy = mood === "success",
      concern = mood === "warning",
      wait = mood === "approval";
    const wave = Math.sin(time * 1.95),
      sweep = Math.sin(age * 3),
      bounce = happy && age < 1.1 ? Math.sin((age * Math.PI) / 1.1) ** 2 : 0;
    const gaze = scan ? sweep : sleep || alert ? 0 : lookX;
    body.position.y = mix(
      body.position.y,
      0.1 +
        (sleep ? -0.13 : 0) +
        wave * (sleep ? 0.019 : 0.058) +
        bounce * 0.245,
    );
    body.rotation.x = mix(
      body.rotation.x,
      sleep ? 0.2 : think ? -0.15 : listen ? 0.12 : lookY * 0.11,
    );
    body.rotation.y = mix(
      body.rotation.y,
      -0.055 +
        (scan ? 0.43 * sweep : think ? 0.2 * Math.sin(age * 2) : gaze * 0.21),
    );
    body.rotation.z = mix(
      body.rotation.z,
      concern
        ? 0.19
        : think
          ? -0.16
          : listen
            ? 0.108
            : wait
              ? -0.145
              : sleep
                ? -0.105
                : alert
                  ? 0.023 * Math.sin(6 * age)
                  : 0.042 * wave,
    );
    const stretch = sleep
      ? -0.24
      : concern
        ? -0.107
        : think
          ? 0.052 * sweep
          : alert
            ? 0.052
            : happy
              ? 0.1 * Math.sin(10 * age) * Math.exp(-age * 1.4)
              : 0;
    body.scale.y = mix(body.scale.y, 1 + wave * 0.017 + stretch);
    body.scale.x = body.scale.z = 1 / Math.sqrt(body.scale.y);
    body.position.z = mix(body.position.z, listen ? 0.32 : alert ? 0.19 : 0);
    const blink = Math.min(1, Math.abs((time % 4.25) - 2.9) * 11);
    for (const { pivot, side, eye, smile } of eyes) {
      pivot.rotation.z = mix(
        pivot.rotation.z,
        side * (concern ? -0.32 : alert ? 0.31 : think ? 0.17 : 0),
      );
      const x = 0.354 * side + 0.054 * gaze,
        y = -0.11 + (think ? 0.064 : 0);
      pivot.position.set(
        x,
        y,
        0.73 * Math.sqrt(1 - (x / 0.79) ** 2 - ((y + 0.21) / 0.61) ** 2) +
          0.009,
      );
      eye.visible = !(sleep || happy);
      smile.visible = !eye.visible;
      smile.rotation.z = sleep ? Math.PI : 0;
      smile.scale.y = sleep ? 0.48 : 0.9;
      eye.scale.set(
        0.104,
        0.18 *
          Math.max(0.07, blink) *
          (listen || alert ? 1.16 : think ? 0.63 : wait ? 0.88 : 1),
        0.078,
      );
    }
  }
  function dispose() {
    for (const resource of [body.geometry, body.material, ink, sphere, arc])
      resource.dispose();
  }
  return { root, pose, dispose };
}
