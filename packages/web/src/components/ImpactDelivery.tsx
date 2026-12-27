import { useId, useLayoutEffect, useRef } from 'react';
import type { BallRow } from '../types';

export const BOUNDARY_DURATION = 380;

export const FOUR_VARIANTS = [
  { id: 'skid', label: 'Boundary skid', path: 'M190 126 Q242 97 292 80 L345 63', contact: [292, 80] },
  { id: 'shallow', label: 'Shallow bounce', path: 'M190 124 Q222 104 254 104 Q287 72 345 63', contact: [254, 104] },
  { id: 'late', label: 'Late bounce', path: 'M190 126 Q240 88 282 91 Q309 69 345 63', contact: [282, 91] },
] as const;

export const SIX_VARIANTS = [
  { id: 'flat', label: 'Flat diagonal', path: 'M108 103 Q149 77 190 80', end: [190, 80], caption: 'Into the stands.' },
  { id: 'southeast', label: 'Southeast loft', path: 'M108 103 Q154 91 169 145', end: [169, 145], caption: 'Into the stands.' },
  { id: 'out', label: 'Out of the park', path: 'M108 103 L193 48', end: [193, 48], caption: 'Out of the park.' },
  { id: 'northeast', label: 'Northeast loft', path: 'M108 103 Q132 36 192 47', end: [192, 47], caption: 'Into the stands.' },
] as const;

export type BoundaryVariant =
  | { runs: 4; shot: (typeof FOUR_VARIANTS)[number] }
  | { runs: 6; shot: (typeof SIX_VARIANTS)[number] };

export function chooseBoundary(ball: BallRow, random = Math.random): BoundaryVariant | undefined {
  const batRuns = ball.batRuns ?? (ball.deliveryType === 'legal' ? ball.runsDelta : 0);
  if (batRuns === 4) {
    return { runs: 4, shot: FOUR_VARIANTS[Math.floor(random() * FOUR_VARIANTS.length)]! };
  }
  if (batRuns === 6) {
    return { runs: 6, shot: SIX_VARIANTS[Math.floor(random() * SIX_VARIANTS.length)]! };
  }
  return undefined;
}

export function deliveryTitle(ball: BallRow): string {
  if (ball.wicketDelta) return 'Wicket.';
  const batRuns = ball.batRuns ?? (ball.deliveryType === 'legal' ? ball.runsDelta : 0);
  const runs = ({ 0: 'Dot ball.', 1: 'Single.', 2: 'Two runs.', 3: 'Three runs.', 4: 'Four.', 6: 'Six.' } as Record<number, string>)[batRuns];
  if (ball.deliveryType === 'wide') return 'Wide.';
  if (ball.deliveryType === 'no-ball') return batRuns ? 'No-ball + ' + (runs ?? ball.label).toLowerCase() : 'No-ball.';
  return runs ?? ball.label;
}

function OvalStadium() {
  return (
    <g stroke="#fff">
      <ellipse cx="108" cy="103" rx="94" ry="60" strokeWidth="2" opacity=".7" />
      <ellipse cx="108" cy="103" rx="82" ry="49" opacity=".5" />
      <ellipse cx="108" cy="103" rx="69" ry="39" strokeWidth="2" />
      <ellipse cx="108" cy="103" rx="56" ry="30" strokeDasharray="3 4" opacity=".6" />
      <path d="M108 43V54M108 152V163M14 103H26M190 103H202M42 61L52 70M164 136L175 145M42 145L52 136M164 70L175 61" opacity=".7" />
      <rect x="99" y="85" width="18" height="36" rx="1" opacity=".6" transform="rotate(-25 108 103)" />
    </g>
  );
}

export function BoundaryArt({ variant, animate }: { variant: BoundaryVariant; animate: boolean }) {
  const routeRef = useRef<SVGPathElement>(null);
  const ballRef = useRef<SVGGElement>(null);
  const streakRef = useRef<SVGGElement>(null);
  const contactRef = useRef<SVGGElement>(null);
  const revealRef = useRef<SVGPathElement>(null);
  const maskId = useId();
  const four = variant.runs === 4 ? variant.shot : undefined;
  const six = variant.runs === 6 ? variant.shot : undefined;
  const [endX, endY] = six?.end ?? [345, 63];

  useLayoutEffect(() => {
    const route = routeRef.current;
    const ball = ballRef.current;
    if (!animate || !route || !ball || typeof route.getTotalLength !== 'function') return;
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motion?.matches) return;

    const length = route.getTotalLength();
    let frame = 0;
    let start: number | undefined;

    function draw(progress: number) {
      const distance = progress * length;
      const point = route!.getPointAtLength(distance);
      const rotation = six ? ' rotate(' + progress * 360 + ')' : '';
      ball!.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')' + rotation);
      revealRef.current?.setAttribute('stroke-dashoffset', String(1 - progress));
      if (four) {
        const before = route!.getPointAtLength(Math.max(0, distance - 1));
        const after = route!.getPointAtLength(Math.min(length, distance + 1));
        const angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
        streakRef.current?.setAttribute('transform', 'rotate(' + angle + ')');
        contactRef.current?.setAttribute('opacity', point.x >= four.contact[0] ? '1' : '0');
      }
    }

    function tick(now: number) {
      start ??= now;
      const progress = motion?.matches ? 1 : Math.min((now - start) / BOUNDARY_DURATION, 1);
      draw(progress);
      if (progress < 1) frame = requestAnimationFrame(tick);
    }

    draw(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, four, six]);

  return (
    <svg className="impact__art" viewBox={four ? '177 0 203 180' : '0 0 230 180'} fill="none" aria-hidden="true">
      {four ? (
        <>
          <path d="M265 12 Q360 90 265 168 L180 168 L180 12Z" fill="#ffffff07" />
          <path d="M265 12 Q360 90 265 168" stroke="#ffbdca" strokeWidth="3.5" strokeDasharray="8 5" />
          <path d="M276 12 Q371 90 276 168" stroke="#ffbdca" strokeWidth="1" opacity=".25" />
          <path ref={routeRef} d={four.path} stroke="#fff" strokeWidth="2" strokeDasharray="5 5" opacity=".75" />
          <g ref={contactRef}>
            {four.id === 'skid'
              ? <path d="M275 91L292 85M283 96L301 90M305 83L321 77" stroke="#ffbdca" strokeWidth="2" strokeLinecap="round" />
              : <ellipse cx={four.contact[0]} cy={four.contact[1] + 8} rx="9" ry="2.5" fill="#ffbdca" opacity=".7" />}
          </g>
        </>
      ) : (
        <>
          <OvalStadium />
          <defs>
            <mask id={maskId}>
              <path ref={revealRef} d={six!.path} pathLength="1" stroke="white" strokeWidth="5" strokeDasharray="1 1" />
            </mask>
          </defs>
          <path ref={routeRef} d={six!.path} stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeDasharray="3 5" mask={'url(#' + maskId + ')'} />
        </>
      )}
      <g ref={ballRef} transform={'translate(' + endX + ' ' + endY + ')'}>
        {four && (
          <>
            <ellipse cy="11" rx="9" ry="2.5" fill="#260611" opacity=".5" />
            <g ref={streakRef} stroke="#ffbdca" strokeWidth="2" strokeLinecap="round">
              <path d="M-28 0H-12M-20 -5H-12M-23 5H-12" />
            </g>
          </>
        )}
        <circle r={four ? '8.5' : '8'} fill="#fff" />
        <path d={four ? 'M-3 -7Q4 0 -3 7M0 -7Q7 0 0 7' : 'M-3 -6Q5 0 -3 6'} stroke="#922039" strokeWidth={four ? '1' : '1.6'} />
      </g>
    </svg>
  );
}

export function DeliveryArt({ ball }: { ball: BallRow }) {
  return (
    <svg className="impact__art impact__art--quiet" viewBox="0 0 160 105" fill="none" aria-hidden="true">
      {ball.wicketDelta ? (
        <>
          <path d="M26 96H142" stroke="#fff" opacity=".3" />
          <path d="M75 91V30M94 91V30M113 91L122 34" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
          <path d="M66 15L84 8M110 9L129 19" stroke="#f05469" strokeWidth="4" strokeLinecap="round" />
          <path d="M8 65L54 54" stroke="#f05469" strokeWidth="2.5" strokeDasharray="5 4" />
          <circle cx="62" cy="52" r="9" fill="#c52d48" />
        </>
      ) : ball.deliveryType === 'legal' && ball.runsDelta > 0 ? (
        <>
          <rect x="50" y="15" width="60" height="76" stroke="#fff" opacity=".25" />
          <path d="M42 25H118M42 81H118" stroke="#fff" opacity=".6" />
          <g stroke="#f05469" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M68 74V32M60 40L68 32L76 40" />
            <path d="M92 32V74M84 66L92 74L100 66" />
          </g>
        </>
      ) : (
        <>
          <circle cx="80" cy="52" r="35" stroke="#fff" opacity=".25" />
          <circle cx="80" cy="52" r="23" stroke="#f05469" strokeWidth="2" />
          <circle cx="80" cy="52" r="10" fill="#f05469" />
          <path d="M75 44Q85 52 75 60" stroke="#fff" />
        </>
      )}
    </svg>
  );
}

export function ImpactDelivery({ ball, variant, animate, preview, playbackKey }: {
  ball: BallRow | undefined;
  variant: BoundaryVariant | undefined;
  animate: boolean;
  preview: boolean;
  playbackKey: number;
}) {
  const title = preview && variant ? (variant.runs === 4 ? 'Four.' : 'Six.') : ball ? deliveryTitle(ball) : 'Awaiting delivery';
  const caption = variant?.runs === 4 ? 'To the rope.' : variant?.shot.caption;
  const total = preview ? variant?.runs : ball?.runsDelta;

  return (
    <section className={'impact' + (variant ? ' impact--boundary' : '')} aria-label="Last delivery" data-variant={variant?.shot.id}>
      <div className="impact__copy">
        <p className="impact__meta">{preview ? 'Boundary preview' : ball?.overLabel ? 'Last delivery · ' + ball.overLabel : 'Last delivery'}{total ? ' / +' + total : ''}</p>
        <h2 className="impact__outcome">{title}</h2>
        {caption && <p className="impact__caption">{caption}</p>}
      </div>
      {variant ? <BoundaryArt key={playbackKey} variant={variant} animate={animate} /> : ball && <DeliveryArt ball={ball} />}
    </section>
  );
}
