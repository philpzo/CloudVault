import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type VaultCanvasMode = "view_only" | "view_download";

interface VaultCanvas3DProps {
  mode: VaultCanvasMode;
  className?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function StaticVaultFallback({ mode }: { mode: VaultCanvasMode }) {
  const isViewOnly = mode === "view_only";
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      <div
        className={
          isViewOnly
            ? "absolute h-44 w-44 rounded-full border border-philpzo-gold/45 transition-transform duration-500"
            : "absolute h-48 w-48 rounded-full border border-electric-500/45 transition-transform duration-500"
        }
        style={{
          transform: isViewOnly ? "rotateX(62deg) rotateZ(-18deg)" : "rotateX(48deg) rotateZ(24deg)",
        }}
      />
      <div
        className="absolute h-36 w-36 rounded-full border border-philpzo-burgundy/65 transition-transform duration-500"
        style={{
          transform: isViewOnly ? "rotateY(54deg) rotateX(20deg)" : "rotateY(28deg) rotateX(-30deg)",
        }}
      />
      <div className="relative flex h-20 w-20 rotate-45 items-center justify-center rounded-2xl border border-philpzo-gold/50 bg-gradient-to-br from-[#2A1D24] via-[#141013] to-[#0B090B] shadow-vault-3d">
        <div className="h-8 w-8 rounded-lg border border-philpzo-gold/40 bg-philpzo-burgundy/60" />
      </div>
    </div>
  );
}

export function VaultCanvas3D({ mode, className }: VaultCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<VaultCanvasMode>(mode);
  const [fallback, setFallback] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setFallback(true);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFallback(true);
      return;
    }

    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      setFallback(true);
      return;
    }

    const scene = new THREE.Scene();
    const initialWidth = Math.max(container.clientWidth, 240);
    const initialHeight = Math.max(container.clientHeight, 240);

    const camera = new THREE.PerspectiveCamera(40, initialWidth / initialHeight, 0.1, 100);
    camera.position.set(0, 0.25, 5.2);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialWidth, initialHeight);
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    container.appendChild(canvas);

    // Architectural lighting
    const ambientLight = new THREE.AmbientLight(0xf6ebd0, 0.65);
    scene.add(ambientLight);

    const goldRimLight = new THREE.DirectionalLight(0xd6a84b, 2.2);
    goldRimLight.position.set(3.5, 4.2, 3.2);
    scene.add(goldRimLight);

    const burgundyRimLight = new THREE.PointLight(0x8e3358, 3.0, 14);
    burgundyRimLight.position.set(-3.2, -2.0, 2.5);
    scene.add(burgundyRimLight);

    const coolAccentLight = new THREE.PointLight(0x2563eb, 1.4, 14);
    coolAccentLight.position.set(2.4, -2.6, -2.0);
    scene.add(coolAccentLight);

    // Central obsidian monolith group
    const vaultGroup = new THREE.Group();
    scene.add(vaultGroup);

    const coreGeo = new THREE.IcosahedronGeometry(0.98, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x161115,
      metalness: 0.72,
      roughness: 0.28,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    vaultGroup.add(coreMesh);

    // Subtle faceted wireframe cage
    const cageGeo = new THREE.OctahedronGeometry(1.18, 0);
    const cageMat = new THREE.MeshBasicMaterial({
      color: 0xd6a84b,
      wireframe: true,
      transparent: true,
      opacity: 0.26,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    vaultGroup.add(cageMesh);

    // Brushed antique gold primary torus ring
    const goldRingGeo = new THREE.TorusGeometry(1.56, 0.036, 16, 72);
    const goldRingMat = new THREE.MeshStandardMaterial({
      color: 0xd6a84b,
      metalness: 0.88,
      roughness: 0.22,
    });
    const goldRing = new THREE.Mesh(goldRingGeo, goldRingMat);
    goldRing.rotation.x = Math.PI * 0.36;
    goldRing.rotation.y = Math.PI * 0.14;
    vaultGroup.add(goldRing);

    // Deep burgundy secondary orbiting torus ring
    const burgundyRingGeo = new THREE.TorusGeometry(1.88, 0.028, 14, 72);
    const burgundyRingMat = new THREE.MeshStandardMaterial({
      color: 0x55263a,
      emissive: 0x2c111d,
      emissiveIntensity: 0.55,
      metalness: 0.68,
      roughness: 0.32,
    });
    const burgundyRing = new THREE.Mesh(burgundyRingGeo, burgundyRingMat);
    burgundyRing.rotation.x = -Math.PI * 0.28;
    burgundyRing.rotation.y = Math.PI * 0.42;
    vaultGroup.add(burgundyRing);

    // Pointer tracking
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };

    function handlePointerMove(event: PointerEvent) {
      const rect = container?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      pointerTarget.y = nx * 0.75;
      pointerTarget.x = -ny * 0.55;
    }

    function handlePointerLeave() {
      pointerTarget.x = 0;
      pointerTarget.y = 0;
    }

    container.addEventListener("pointermove", handlePointerMove);
    container.addEventListener("pointerleave", handlePointerLeave);

    // Resize handling
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !renderer) return;
        const w = Math.max(Math.floor(entry.contentRect.width), 200);
        const h = Math.max(Math.floor(entry.contentRect.height), 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      resizeObserver.observe(container);
    }

    let animationFrameId = 0;
    const clock = new THREE.Clock();
    const goldColor = new THREE.Color(0xd6a84b);
    const electricColor = new THREE.Color(0x60a5fa);

    function animate() {
      animationFrameId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const isViewOnly = modeRef.current === "view_only";

      // Smooth pointer interpolation
      pointerCurrent.x += (pointerTarget.x - pointerCurrent.x) * 0.06;
      pointerCurrent.y += (pointerTarget.y - pointerCurrent.y) * 0.06;

      vaultGroup.rotation.x = pointerCurrent.x + Math.sin(elapsed * 0.5) * 0.06;
      vaultGroup.rotation.y = pointerCurrent.y + elapsed * 0.22;

      coreMesh.rotation.y = -elapsed * 0.16;
      cageMesh.rotation.y = elapsed * 0.12;
      cageMesh.rotation.z = Math.sin(elapsed * 0.4) * 0.15;

      // Mode-driven ring tilt and accent shift
      const targetGoldTiltX = isViewOnly ? Math.PI * 0.36 : Math.PI * 0.18;
      const targetBurgundyTiltX = isViewOnly ? -Math.PI * 0.28 : -Math.PI * 0.45;
      goldRing.rotation.x += (targetGoldTiltX - goldRing.rotation.x) * 0.05;
      goldRing.rotation.z = elapsed * (isViewOnly ? 0.18 : 0.28);

      burgundyRing.rotation.x += (targetBurgundyTiltX - burgundyRing.rotation.x) * 0.05;
      burgundyRing.rotation.z = -elapsed * 0.14;

      cageMat.color.lerp(isViewOnly ? goldColor : electricColor, 0.06);
      coolAccentLight.intensity += ((isViewOnly ? 0.9 : 3.2) - coolAccentLight.intensity) * 0.06;
      burgundyRimLight.intensity += ((isViewOnly ? 3.4 : 1.8) - burgundyRimLight.intensity) * 0.06;

      renderer?.render(scene, camera);
    }

    animate();

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      container.removeEventListener("pointermove", handlePointerMove);
      container.removeEventListener("pointerleave", handlePointerLeave);
      resizeObserver?.disconnect();

      coreGeo.dispose();
      coreMat.dispose();
      cageGeo.dispose();
      cageMat.dispose();
      goldRingGeo.dispose();
      goldRingMat.dispose();
      burgundyRingGeo.dispose();
      burgundyRingMat.dispose();

      renderer?.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div ref={containerRef} className={className} aria-hidden="true">
      {fallback ? <StaticVaultFallback mode={mode} /> : null}
    </div>
  );
}

export default VaultCanvas3D;
