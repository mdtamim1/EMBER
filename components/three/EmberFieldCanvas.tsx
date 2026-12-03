'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const VERTEX_SHADER = `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uScroll;
  uniform float uPixelRatio;
  attribute float aScale;
  attribute float aSpeed;
  attribute float aSeed;
  varying float vAlpha;
  varying float vHeat;
  varying float vDofBlur;

  void main() {
    vec3 pos = position;
    float scrollLift = uScroll * (0.9 + aSeed * 1.4);
    float cycle = mod(pos.y + uTime * aSpeed + scrollLift + 6.0, 12.0) - 6.0;
    pos.y = cycle;

    // Gentle upward thermal turbulence + pointer & device tilt response
    pos.x += sin(uTime * 0.7 + aSeed * 6.28) * 0.36 + uPointer.x * (0.45 + abs(pos.z) * 0.14);
    pos.z += cos(uTime * 0.55 + aSeed * 4.71) * 0.25 + uPointer.y * 0.25;

    // Fade smoothly near bottom spawn and top dissipation
    float edgeFade = smoothstep(-6.0, -3.4, cycle) * (1.0 - smoothstep(2.6, 6.0, cycle));
    float flicker = 0.65 + 0.35 * sin(uTime * (2.5 + aSeed * 3.2) + aSeed * 19.0);

    // Lightweight Depth-of-Field (DOF): foreground & background bokeh soften gradually
    float dofDistance = clamp(abs(pos.z) / 3.0, 0.0, 1.0);
    vDofBlur = dofDistance;
    vAlpha = edgeFade * flicker * (1.0 - dofDistance * 0.35);
    vHeat = aSeed;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float blurExpand = 1.0 + dofDistance * 0.65;
    gl_PointSize = aScale * blurExpand * uPixelRatio * (185.0 / max(1.5, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = `
  varying float vAlpha;
  varying float vHeat;
  varying float vDofBlur;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    // Crisp hot center + soft bloom halo attenuated by DOF plane
    float sharpness = mix(2.2, 1.15, vDofBlur);
    float glow = pow(max(0.0, 1.0 - dist * 2.0), sharpness);
    float corona = exp(-dist * dist * (12.0 - vDofBlur * 5.0)) * 0.55;

    vec3 redFlame = vec3(0.90, 0.14, 0.11);
    vec3 emberOrange = vec3(1.0, 0.42, 0.10);
    vec3 moltenGold = vec3(1.0, 0.80, 0.42);

    vec3 color = mix(redFlame, emberOrange, smoothstep(0.0, 0.55, vHeat));
    color = mix(color, moltenGold, smoothstep(0.55, 1.0, vHeat) * glow);

    gl_FragColor = vec4(color, (glow + corona) * vAlpha * 0.78);
  }
`;

function createSeededValue(index: number, salt: number): number {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function EmberParticles({ count }: { count: number }) {
  const pointerRef = useRef({ x: 0, y: 0 });
  const scrollTargetRef = useRef(0);
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -(event.clientY / window.innerHeight) * 2 + 1;
    };
    const onDeviceTilt = (event: DeviceOrientationEvent) => {
      if (event.gamma === null || event.beta === null) return;
      pointerRef.current.x = THREE.MathUtils.clamp(event.gamma / 32, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp((event.beta - 35) / 32, -1, 1);
    };
    const onScroll = () => {
      scrollTargetRef.current = window.scrollY / 240;
    };

    onScroll();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onDeviceTilt, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onDeviceTilt);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const { geometry, uniforms } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const speeds = new Float32Array(count);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (createSeededValue(i, 1) - 0.5) * 14;
      positions[i * 3 + 1] = (createSeededValue(i, 2) - 0.5) * 12;
      positions[i * 3 + 2] = (createSeededValue(i, 3) - 0.5) * 6;
      scales[i] = 0.55 + createSeededValue(i, 4) * 1.45;
      speeds[i] = 0.32 + createSeededValue(i, 5) * 0.75;
      seeds[i] = createSeededValue(i, 6);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const uni = {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uScroll: { value: 0 },
      uPixelRatio: {
        value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, 1.75) : 1,
      },
    };

    return { geometry: geo, uniforms: uni };
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((_, delta) => {
    if (!materialRef.current) return;
    materialRef.current.uniforms.uTime.value += Math.min(delta, 0.05);
    materialRef.current.uniforms.uScroll.value = THREE.MathUtils.lerp(
      materialRef.current.uniforms.uScroll.value as number,
      scrollTargetRef.current,
      0.08,
    );
    const currentPointer = materialRef.current.uniforms.uPointer.value as THREE.Vector2;
    currentPointer.x = THREE.MathUtils.lerp(currentPointer.x, pointerRef.current.x, 0.05);
    currentPointer.y = THREE.MathUtils.lerp(currentPointer.y, pointerRef.current.y, 0.05);
  });

  return (
    <points geometry={geometry}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

export default function EmberFieldCanvas({ count, dpr }: { count: number; dpr: [number, number] }) {
  return (
    <Canvas
      dpr={dpr}
      camera={{ position: [0, 0, 7], fov: 50 }}
      gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
      style={{ pointerEvents: 'none' }}
    >
      <EmberParticles count={count} />
    </Canvas>
  );
}
