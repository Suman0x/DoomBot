import React, { Suspense, useEffect, useRef, useState } from 'react';
import { PlacedComponent, RobotAppearance } from '@doombot/shared';
import { getFeatureCardClipPath } from '../lib/heroPath';
import { useUiStore } from '../store/uiStore';

const Robot3DViewport = React.lazy(() =>
  import('./Robot3DViewport').then((m) => ({ default: m.Robot3DViewport }))
);

interface LandingFeatureCardProps {
  title: string;
  description: string;
  chassisType: string;
  components: PlacedComponent[];
  appearance: RobotAppearance;
  index: number;
}

export const LandingFeatureCard: React.FC<LandingFeatureCardProps> = ({
  title,
  description,
  chassisType,
  components,
  appearance,
  index,
}) => {
  const theme = useUiStore((s) => s.theme);
  const panelRef = useRef<HTMLDivElement>(null);
  const [clipPath, setClipPath] = useState<string>('none');
  const [entered, setEntered] = useState(false);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const update = () => {
      setClipPath(getFeatureCardClipPath(el.clientWidth, el.clientHeight));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const preIo = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNearViewport(true);
          preIo.disconnect();
        }
      },
      { rootMargin: '220px' }
    );
    preIo.observe(el);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setEntered(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => {
      preIo.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <article
      className="group relative flex flex-col justify-end min-h-[390px] sm:min-h-[420px] px-6 pb-8 pt-[195px] sm:pt-[215px] transition-all duration-700"
      style={{
        transitionTimingFunction: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        transitionDelay: `${index * 90}ms`,
        opacity: entered ? 1 : 0,
        transform: entered ? 'translateY(0)' : 'translateY(32px)',
      }}
    >
      {/* Chamfered Panel — Matte Obsidian in Dark, Mist (#F6F6F6) in Light */}
      <div
        ref={panelRef}
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 top-[26%] bg-[#F1F5F9] border border-[#CBD5E1] shadow-[0_8px_24px_-14px_rgba(15,23,42,0.16)] dark:bg-[#131317] dark:border-[#202026] dark:shadow-none transition-shadow duration-300 group-hover:shadow-[0_18px_40px_-20px_rgba(15,27,36,0.32)] dark:group-hover:shadow-[0_22px_50px_-20px_rgba(100,140,255,0.22)]"
        style={{ clipPath }}
      />

      {/* Transparent 3D Robot Render — overflows the panel top & lifts slightly on hover */}
      <div
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[108%] h-[255px] sm:h-[270px] z-10 transition-transform duration-500 group-hover:-translate-y-2 group-hover:-rotate-1"
        style={{ transitionTimingFunction: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }}
      >
        {nearViewport && (
          <Suspense fallback={null}>
            <Robot3DViewport
              chassisType={chassisType}
              components={components}
              appearance={appearance}
              autoRotate
              interactive={false}
              showGrid={false}
              enableShadows={false}
              forceTheme={theme}
              cameraView="iso"
              globalScale={1.08}
            />
          </Suspense>
        )}
      </div>

      {/* Title overlaps the lower edge of the 3D render */}
      <div className="relative z-20 pointer-events-none">
        <h3 className="font-display text-[32px] sm:text-[36px] font-bold leading-none tracking-[-0.025em] text-[#0B1220] dark:text-[#FFFFFF]">
          {title}
        </h3>
        <p className="font-bai text-[15px] font-normal leading-[1.4] text-[#334155] dark:text-[#8A8A94] max-w-[34ch] mt-3">
          {description}
        </p>
      </div>
    </article>
  );
};
