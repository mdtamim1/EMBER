'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import type { FlameOrbMode } from '@/types';
import { usePerformance } from './PerformanceContext';

export const ORB_MODE_PALETTE: Record<
  FlameOrbMode,
  { core: string; mid: string; rim: string; ring: string; speed: number }
> = {
  idle: {
    core: '#FFB347',
    mid: '#FF6A1A',
    rim: '#E5231B',
    ring: '#FF8A3D',
    speed: 1.0,
  },
  scanning: {
    core: '#FFF0C2',
    mid: '#FF7B29',
    rim: '#FFB347',
    ring: '#FFD28A',
    speed: 2.2,
  },
  on_duty: {
    core: '#FFB347',
    mid: '#FF6A1A',
    rim: '#22C55E',
    ring: '#4ADE80',
    speed: 1.25,
  },
  alert: {
    core: '#FF9A62',
    mid: '#E5231B',
    rim: '#991B1B',
    ring: '#EF4444',
    speed: 2.6,
  },
};

const ORB_VERTEX = `
  uniform float uTime;
  uniform float uPulseSpeed;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying float vNoise;

  void main() {
    float wave =
      sin(position.x * 3.4 + uTime * uPulseSpeed) *
      cos(position.y * 3.1 - uTime * (uPulseSpeed * 0.85)) *
      sin(position.z * 2.8 + uTime * 0.7);
    vNoise = wave;

    vec3 displaced = position + normal * (wave * 0.085);
    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const ORB_FRAGMENT = `
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uRimColor;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying float vNoise;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.1);

    vec3 base = mix(uCoreColor, uMidColor, clamp(0.48 + vNoise * 1.6, 0.0, 1.0));
    vec3 finalColor = mix(base, uRimColor, fresnel);
    finalColor += uCoreColor * fresnel * 0.55;

    gl_FragColor = vec4(finalColor, 0.96);
  }
`;

const BLOOM_SHELL_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BLOOM_SHELL_FRAGMENT = `
  uniform vec3 uBloomColor;
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
    gl_FragColor = vec4(uBloomColor, rim * 0.52);
  }
`;

function OrbScene({ mode, interactive }: { mode: FlameOrbMode; interactive: boolean }) {
  const { enableComplexShaders } = usePerformance();
  const groupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const shaderRef = useRef<THREE.ShaderMaterial>(null);
  const bloomShaderRef = useRef<THREE.ShaderMaterial>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const scrollTargetRef = useRef(0);

  const palette = ORB_MODE_PALETTE[mode];

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPulseSpeed: { value: palette.speed },
      uCoreColor: { value: new THREE.Color(palette.core) },
      uMidColor: { value: new THREE.Color(palette.mid) },
      uRimColor: { value: new THREE.Color(palette.rim) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const bloomUniforms = useMemo(
    () => ({
      uBloomColor: { value: new THREE.Color(palette.mid) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (shaderRef.current) {
      shaderRef.current.uniforms.uPulseSpeed.value = palette.speed;
      (shaderRef.current.uniforms.uCoreColor.value as THREE.Color).set(palette.core);
      (shaderRef.current.uniforms.uMidColor.value as THREE.Color).set(palette.mid);
      (shaderRef.current.uniforms.uRimColor.value as THREE.Color).set(palette.rim);
    }
    if (bloomShaderRef.current) {
      (bloomShaderRef.current.uniforms.uBloomColor.value as THREE.Color).set(palette.mid);
    }
  }, [palette]);

  useEffect(() => {
    if (!interactive) return;

    const handlePointer = (event: PointerEvent) => {
      pointerRef.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -(event.clientY / window.innerHeight) * 2 + 1;
    };

    const handleTilt = (event: DeviceOrientationEvent) => {
      if (event.gamma === null || event.beta === null) return;
      pointerRef.current.x = THREE.MathUtils.clamp(event.gamma / 35, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp((event.beta - 35) / 35, -1, 1);
    };

    const handleScroll = () => {
      scrollTargetRef.current = THREE.MathUtils.clamp(window.scrollY / 600, 0, 1);
    };

    handleScroll();
    window.addEventListener('pointermove', handlePointer, { passive: true });
    window.addEventListener('deviceorientation', handleTilt, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointer);
      window.removeEventListener('deviceorientation', handleTilt);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [interactive]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (shaderRef.current) {
      shaderRef.current.uniforms.uTime.value += dt;
    }

    if (groupRef.current) {
      const targetRotY = interactive
        ? pointerRef.current.x * 0.45 + scrollTargetRef.current * 0.35
        : 0;
      const targetRotX = interactive
        ? -pointerRef.current.y * 0.32 + scrollTargetRef.current * 0.2
        : 0;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        targetRotY,
        0.06,
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        targetRotX,
        0.06,
      );
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * 0.48 * palette.speed;
      ring1Ref.current.rotation.x += dt * 0.18;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.y -= dt * 0.52 * palette.speed;
      ring2Ref.current.rotation.z -= dt * 0.22;
    }
  });

  return (
    <>
      <ambientLight intensity={0.6} />
      <pointLight position={[3, 3, 4]} intensity={2.4} color={palette.core} />
      <pointLight position={[-3, -2, 2]} intensity={1.6} color={palette.rim} />

      <Float speed={2.0} rotationIntensity={0.25} floatIntensity={0.45}>
        <group ref={groupRef}>
          {/* Inner glowing plasma orb */}
          <mesh>
            <sphereGeometry
              args={[1.05, enableComplexShaders ? 48 : 28, enableComplexShaders ? 48 : 28]}
            />
            {enableComplexShaders ? (
              <shaderMaterial
                ref={shaderRef}
                vertexShader={ORB_VERTEX}
                fragmentShader={ORB_FRAGMENT}
                uniforms={uniforms}
                transparent
              />
            ) : (
              <meshStandardMaterial
                color={palette.mid}
                emissive={palette.core}
                emissiveIntensity={0.8}
                roughness={0.25}
                metalness={0.3}
              />
            )}
          </mesh>

          {/* Lightweight additive volumetric glow bloom shell */}
          {enableComplexShaders && (
            <mesh>
              <sphereGeometry args={[1.28, 32, 32]} />
              <shaderMaterial
                ref={bloomShaderRef}
                vertexShader={BLOOM_SHELL_VERTEX}
                fragmentShader={BLOOM_SHELL_FRAGMENT}
                uniforms={bloomUniforms}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                side={THREE.BackSide}
              />
            </mesh>
          )}

          {/* Primary tilted ember halo ring */}
          <mesh ref={ring1Ref} rotation={[1.1, 0.35, 0]}>
            <torusGeometry args={[1.55, 0.032, 16, 84]} />
            <meshBasicMaterial
              color={palette.ring}
              transparent
              opacity={0.78}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Secondary orbital counter-ring */}
          <mesh ref={ring2Ref} rotation={[-0.85, 0.7, 0.4]}>
            <torusGeometry args={[1.82, 0.018, 12, 72]} />
            <meshBasicMaterial
              color={palette.core}
              transparent
              opacity={0.45}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Subtle orbiting sparks */}
          <Sparkles
            count={enableComplexShaders ? 26 : 12}
            scale={3.8}
            size={2.2}
            speed={0.45 * palette.speed}
            color={palette.core}
          />
        </group>
      </Float>
    </>
  );
}

export default function FlameOrbCanvas({
  mode,
  interactive,
  dpr,
}: {
  mode: FlameOrbMode;
  interactive: boolean;
  dpr: [number, number];
}) {
  return (
    <Canvas
      dpr={dpr}
      camera={{ position: [0, 0, 5.2], fov: 42 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
    >
      <OrbScene mode={mode} interactive={interactive} />
    </Canvas>
  );
}
