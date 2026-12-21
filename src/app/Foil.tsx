"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { useTexture, Environment, Lightformer } from "@react-three/drei";
import * as T from "three";
import { Suspense, useMemo, useRef, useState, useEffect } from "react";
import { gsap } from "gsap";
import { Howl } from "howler";

type Props = {
  tier: number;
  open: boolean;
  progress: number;
  muted: boolean;
  reduce: boolean;
  tear: (x: number) => void;
};
function Pouch({
  tier,
  progress,
  reduce,
  open,
  tilt,
}: { tilt: { x: number; y: number } } & Props) {
  const [map, normal] = useTexture([`/${tier}.webp`, "/n.png"]);
  map.colorSpace = T.SRGBColorSpace;
  const group = useRef<T.Group>(null),
    amount = useMemo(() => ({ value: 0 }), []);
  const sheets = useMemo(
    () =>
      [false, true].map((top) => {
        const geo = new T.PlaneGeometry(1, 1, 100, 64),
          pos = geo.attributes.position,
          uv = geo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const x = uv.getX(i),
            y = uv.getY(i),
            line = 0.905 + 0.008 * Math.sin(x * 213) + 0.004 * Math.cos(x * 96),
            v = top ? line + y * (1 - line) : line * y;
          const body = Math.max(
            0,
            Math.min(1, (v - 0.063) * 25, (0.94 - v) * 25),
          );
          pos.setXYZ(
            i,
            (x - 0.5) * 1.85 * (1 - 0.052 * body * Math.sin(v * Math.PI)),
            (v - 0.5) * 3.4,
            0.19 * body * Math.sin(x * Math.PI) +
              0.008 * Math.sin(120 * v) * (1 - body),
          );
          uv.setY(i, v);
        }
        geo.computeVertexNormals();
        return geo;
      }),
    [],
  );
  useFrame(({ clock }) => {
    if (!group.current) return;
    const g = group.current,
      t = reduce ? 0 : clock.elapsedTime;
    amount.value = progress;
    g.rotation.set(
      reduce ? 0 : -tilt.y * 0.2,
      reduce ? 0 : tilt.x * 0.36 + Math.sin(t) * 0.08,
      open ? 0 : -0.115 + 0.022 * Math.sin(t),
    );
    g.position.y = 0.045 * Math.sin(t * 1.7);
  });
  return (
    <group ref={group}>
      {sheets.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshPhysicalMaterial
            map={map}
            normalMap={normal}
            normalScale={new T.Vector2(0.12, 0.12)}
            side={T.DoubleSide}
            alphaTest={0.3}
            roughness={0.42}
            metalness={0.22}
            iridescence={0.65}
            toneMapped={false}
            customProgramCacheKey={() => String(i)}
            onBeforeCompile={(shader) => {
              if (!i) return;
              shader.uniforms.rip = amount;
              shader.vertexShader =
                "uniform float rip;\n" +
                shader.vertexShader.replace(
                  "#include <begin_vertex>",
                  `#include <begin_vertex>
 float q=max(0.,rip-uv.x); float curl=sin(q*5.);transformed.y+=q*.86;transformed.z+=curl*.21;transformed.x+=q*q*.55;`,
                );
            }}
          />
        </mesh>
      ))}
    </group>
  );
}
export default function Foil(p: Props) {
  const [gl, set] = useState(false),
    [loaded, show] = useState(false);
  const tilt = useRef({ x: 0, y: 0 }),
    audio = useRef<Howl | null>(null),
    last = useRef(0),
    drag = useRef(false);
  useEffect(() => {
    try {
      set(!!document.createElement("canvas").getContext("webgl2"));
    } catch {}
    audio.current = new Howl({ src: ["/rip.wav"] });
    function gyro(e: DeviceOrientationEvent) {
      tilt.current.x = Math.min(1, Math.max(-1, (e.gamma || 0) / 35));
    }
    window.addEventListener("deviceorientation", gyro);
    return () => {
      window.removeEventListener("deviceorientation", gyro);
      audio.current?.unload();
    };
  }, []);
  function move(e: React.PointerEvent<HTMLDivElement>) {
    let r = e.currentTarget.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    tilt.current.x = x * 2 - 1;
    tilt.current.y = y * 2 - 1;
    if (!drag.current || !p.open) return;
    let q = Math.min(1, Math.max(0, (x - 0.21) / 0.56));
    if (q <= p.progress || q - p.progress > 0.32) return;
    const speed = Math.min(1, Math.abs(e.movementX) / 12 + 0.18);
    if (Date.now() - last.current > 58) {
      last.current = Date.now();
      if (!p.muted) {
        audio.current?.volume(speed);
        audio.current?.play();
      }
      if (!p.reduce) {
        navigator.vibrate?.(speed * 25);
        for (let i = 0; i < 5; i++) {
          let f = document.createElement("i");
          f.className = "fleck";
          f.style.left = x * 100 + "%";
          e.currentTarget.append(f);
          gsap.to(f, {
            x: Math.sin(i * 17 + q) * 80,
            y: Math.cos(i * 7) * 95,
            rotation: 300,
            opacity: 0,
            duration: 0.45,
            onComplete: () => {
              f.remove();
            },
          });
        }
      }
    }
    p.tear(q > 0.95 ? 1 : q);
  }
  return (
    <div
      className={"foil " + (p.open ? "rip" : "")}
      onPointerDown={(e) => {
        if (!p.open) return;
        let r = e.currentTarget.getBoundingClientRect();
        if (e.clientY - r.top > r.height * 0.32) return;
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onLostPointerCapture={() => (drag.current = false)}
      onPointerLeave={() => {
        tilt.current.x = 0;
        tilt.current.y = 0;
      }}
    >
      {(!gl || !loaded) && (
        <img
          alt="Sealed foil pack"
          draggable={false}
          style={{
            transform: `rotate(${p.open ? 0 : 7}deg)`,
            clipPath: `polygon(0 10%,${p.progress * 100}% 10%,${p.progress * 100}% 0,100% 0,100% 100%,0 100%)`,
          }}
          src={`/${p.tier}.webp`}
        />
      )}
      {gl && (
        <Canvas
          dpr={[1, 1.6]}
          orthographic
          camera={{ position: [0, 0, 5], zoom: 100 }}
          onCreated={({ gl }) =>
            gl.domElement.addEventListener("webglcontextlost", () => set(false))
          }
        >
          <ambientLight intensity={3.1} />
          <Environment frames={1} resolution={64}>
            <Lightformer
              form="rect"
              intensity={1.1}
              position={[3, 1, 4]}
              scale={[1, 6, 1]}
              color="#e7baff"
            />
            <Lightformer
              form="rect"
              intensity={1.2}
              position={[-4, 2, 3]}
              scale={[1, 6, 1]}
              color="#aebaff"
            />
          </Environment>
          <directionalLight position={[3, 4, 5]} intensity={0.72} />
          <directionalLight
            position={[-4, 2, 1]}
            color="#dd88ff"
            intensity={2}
          />
          <Suspense fallback={null}>
            <Fit ready={() => show(true)}>
              <Pouch {...p} tilt={tilt.current} />
            </Fit>
          </Suspense>
        </Canvas>
      )}
      {p.open && (
        <div
          className="tearline"
          style={{
            left: `${21 + 56 * p.progress}%`,
            width: `${56 * (1 - p.progress)}%`,
          }}
        >
          ➜
        </div>
      )}
    </div>
  );
}
function Fit({
  children,
  ready,
}: {
  children: React.ReactNode;
  ready: () => void;
}) {
  let ref = useRef<T.Group>(null);
  useEffect(() => {
    ready();
  }, []);
  useFrame((s) => ref.current?.scale.setScalar(s.viewport.height / 3.86));
  return <group ref={ref}>{children}</group>;
}
