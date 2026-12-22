import { useEffect, useRef } from "react";

interface ConfettiProps {
  burstKey: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  spin: number;
  color: string;
  shape: "rect" | "circle" | "ribbon";
  life: number;
  maxLife: number;
  wobble: number;
}

const COLORS = ["#D6FF5C", "#FF805C", "#F5F1E6", "#9CFFB0", "#FFD166", "#8AB4FF"];

/** Lightweight celebratory burst. No dependencies, stops itself, respects reduced motion. */
export function Confetti({ burstKey }: ConfettiProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (burstKey <= 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const particles: Particle[] = [];
    const spawn = (originX: number, originY: number, angle: number, spread: number, count: number, power: number) => {
      for (let i = 0; i < count; i += 1) {
        const a = angle + (Math.random() - 0.5) * spread;
        const speed = power * (0.55 + Math.random() * 0.65);
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          size: 6 + Math.random() * 7,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.28,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
          shape: Math.random() < 0.22 ? "circle" : Math.random() < 0.5 ? "ribbon" : "rect",
          life: 0,
          maxLife: 140 + Math.random() * 70,
          wobble: Math.random() * Math.PI * 2,
        });
      }
    };

    // Two side cannons + a soft center pop.
    spawn(-10, height * 0.62, -Math.PI / 3.1, 0.65, 56, 15);
    spawn(width + 10, height * 0.62, -Math.PI + Math.PI / 3.1, 0.65, 56, 15);
    spawn(width / 2, height * 0.34, -Math.PI / 2, Math.PI * 1.3, 46, 11);

    let frame = 0;
    let raf = 0;

    const draw = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of particles) {
        p.life += 1;
        if (p.life > p.maxLife) continue;
        alive += 1;
        p.vy += 0.24; // gravity
        p.vx *= 0.992;
        p.vy *= 0.992;
        p.x += p.vx + Math.sin(p.wobble + p.life * 0.09) * 0.7;
        p.y += p.vy;
        p.rotation += p.spin;
        const fade = Math.min(1, (p.maxLife - p.life) / 28);

        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.36, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "ribbon") {
          ctx.fillRect(-p.size * 0.22, -p.size * 1.1, p.size * 0.44, p.size * 2.2);
        } else {
          ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        }
        ctx.restore();
      }

      if (alive > 0 && frame < 320) {
        raf = requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, width, height);
    };
  }, [burstKey]);

  return <canvas ref={canvasRef} className="confetti-canvas" aria-hidden="true" />;
}
