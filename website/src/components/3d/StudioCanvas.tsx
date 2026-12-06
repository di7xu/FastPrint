import {
  Component,
  type ErrorInfo,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, PerformanceMonitor } from '@react-three/drei';

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

class WebGLErrorBoundary extends Component<
  ErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Gracefully show non-WebGL hardware card fallback
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface StudioCanvasProps {
  children: ReactNode;
  cameraPosition?: [number, number, number];
  fov?: number;
  className?: string;
  fallbackTitle?: string;
  fallbackSubtitle?: string;
}

export function StudioCanvas({
  children,
  cameraPosition = [0, 2.2, 5.4],
  fov = 38,
  className = '',
  fallbackTitle = 'Interactive 3D Studio Preview',
  fallbackSubtitle = 'Hardware view ready on WebGL-enabled browsers.',
}: StudioCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  const [dpr, setDpr] = useState(1.5);
  const [webglSupported, setWebglSupported] = useState(true);

  useEffect(() => {
    try {
      const testCanvas = document.createElement('canvas');
      const gl =
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl') ||
        testCanvas.getContext('experimental-webgl');
      if (!gl) setWebglSupported(false);
    } catch {
      setWebglSupported(false);
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fallback = (
    <div className="flex h-full w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#12151C] p-6 text-center text-white">
      <div className="mb-2 h-2 w-10 rounded-full bg-[#0D6E6E]" />
      <p className="text-sm font-semibold">{fallbackTitle}</p>
      <p className="mt-1 max-w-xs text-xs text-slate-400">{fallbackSubtitle}</p>
    </div>
  );

  if (!webglSupported) {
    return (
      <div ref={containerRef} className={className}>
        {fallback}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <WebGLErrorBoundary fallback={fallback}>
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center rounded-2xl bg-[#12151C] text-xs font-mono-tech text-slate-400">
              Initializing 3D Studio...
            </div>
          }
        >
          <Canvas
            shadows="soft"
            dpr={dpr}
            frameloop={inView ? 'always' : 'never'}
            camera={{ position: cameraPosition, fov, near: 0.1, far: 60 }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
          >
            <PerformanceMonitor
              onDecline={() => setDpr(1)}
              onIncline={() => setDpr(1.5)}
            />
            <ambientLight intensity={0.65} />
            <directionalLight
              position={[5, 8, 5]}
              intensity={1.35}
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
            />
            <pointLight position={[-4, 3, -3]} intensity={0.6} color="#2DD4BF" />
            <Environment preset="city" environmentIntensity={0.45} />
            {children}
          </Canvas>
        </Suspense>
      </WebGLErrorBoundary>
    </div>
  );
}
