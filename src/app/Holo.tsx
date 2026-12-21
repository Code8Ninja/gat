"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, useState, useEffect } from "react";
import { ShaderMaterial } from "three";
function Spectrum() {
  const material = useRef<ShaderMaterial>(null);
  useFrame(({ pointer, clock }) => {
    if (material.current)
      material.current.uniforms.tilt.value =
        pointer.x + 0.3 * pointer.y + 0.12 * Math.sin(clock.elapsedTime * 2);
  });
  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={material}
        transparent
        uniforms={{ tilt: { value: 0 } }}
        vertexShader={`varying vec2 v;void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}`}
        fragmentShader={`varying vec2 v;uniform float tilt;void main(){float s=v.x+v.y*.4-.65-tilt*.69;vec3 rgb=.52+.48*cos(18.*s+vec3(0.,2.,4.));gl_FragColor=vec4(rgb,.38*exp(-s*s*22.)*(.8+.2*cos(340.*v.y)));}`}
      />
    </mesh>
  );
}
export default function Holo() {
  const [ok, set] = useState(false);
  useEffect(() => {
    set(!!document.createElement("canvas").getContext("webgl2"));
  }, []);
  if (!ok) return null;
  return (
    <span style={{ position: "absolute", inset: 0, mixBlendMode: "screen" }}>
      <Canvas dpr={1}>
        <Spectrum />
      </Canvas>
    </span>
  );
}
