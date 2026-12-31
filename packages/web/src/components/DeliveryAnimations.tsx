import { useId, useLayoutEffect, useRef, useState } from 'react';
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
  { id: 'northeast', label: 'Northeast loft', path: 'M108 103 Q132 36 192 47', end: [192, 47], caption: 'Out of the park.' },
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

const DOT_VARIANTS = [
  { id: 'dead-bat', label: 'Original dead bat' },
  { id: 'block-bounce', label: 'Active block & bounce' },
  { id: 'smother', label: 'Defensive smother' },
  { id: 'play-miss', label: 'Play & miss' },
] as const;

const RUN_VARIANTS = {
  1: { id: 'single', label: 'ONE.', caption: 'QUICK SINGLE.' },
  2: { id: 'double', label: 'TWO.', caption: 'BACK FOR TWO.' },
  3: { id: 'triple', label: 'THREE.', caption: 'THREE COMPLETED.' },
} as const;

const NO_BALL_VARIANTS = [
  { id: 'steeper', label: 'Steeper' },
  { id: 'crossed-ball', label: 'Crossed ball' },
] as const;

export const LEGACY_ANGLED_PITCH_WIDE_VARIANTS = [
  { id: 'wide-rev-04', path: 'M63 0 Q76 39 99 86 Q122 76 157 111', bounce: [99, 86] },
  { id: 'early-deviation', path: 'M63 0 Q76 26 87 63 Q111 65 157 113', bounce: [87, 63] },
] as const;

const WICKET_VARIANTS = [
  { id: 'clean-bowled' },
  { id: 'off-stump-uprooted' },
] as const;

export const NATURAL_BOUNCE_WIDE_VARIANTS = [
  { id: 'natural-bounce-right', direction: 'right' },
  { id: 'natural-bounce-left', direction: 'left' },
] as const;

type AngledPitchWideShot = (typeof LEGACY_ANGLED_PITCH_WIDE_VARIANTS)[number];
type NaturalBounceWideShot = (typeof NATURAL_BOUNCE_WIDE_VARIANTS)[number];
type WideShot = AngledPitchWideShot | NaturalBounceWideShot;
type WicketShot = (typeof WICKET_VARIANTS)[number];
type NoBallShot = (typeof NO_BALL_VARIANTS)[number];
type DotShot = (typeof DOT_VARIANTS)[number];
type RunCount = keyof typeof RUN_VARIANTS;
type MotionVariant =
  | { runs: 'wide'; shot: WideShot }
  | { runs: 'wicket'; shot: WicketShot }
  | { runs: 'no-ball'; shot: NoBallShot }
  | { runs: 0; shot: DotShot }
  | { runs: RunCount; shot: (typeof RUN_VARIANTS)[RunCount] };

export type DeliveryVariant = BoundaryVariant | MotionVariant;

export function chooseDeliveryVariant(ball: BallRow, random = Math.random): DeliveryVariant | undefined {
  if (ball.wicketDelta) {
    return { runs: 'wicket', shot: WICKET_VARIANTS[Math.floor(random() * WICKET_VARIANTS.length)]! };
  }
  if (ball.deliveryType === 'wide') {
    return { runs: 'wide', shot: NATURAL_BOUNCE_WIDE_VARIANTS[Math.floor(random() * NATURAL_BOUNCE_WIDE_VARIANTS.length)]! };
  }
  if (ball.deliveryType === 'no-ball') {
    const shot = noBallBoundary(ball)
      ? NO_BALL_VARIANTS[0]
      : NO_BALL_VARIANTS[Math.floor(random() * NO_BALL_VARIANTS.length)]!;
    return { runs: 'no-ball', shot };
  }
  if (ball.deliveryType !== 'legal') return undefined;
  const runs = ball.batRuns ?? ball.runsDelta;
  if (runs === 0 && ball.runsDelta === 0) {
    return { runs: 0, shot: DOT_VARIANTS[Math.floor(random() * DOT_VARIANTS.length)]! };
  }
  if (runs === 1 || runs === 2 || runs === 3) {
    return { runs, shot: RUN_VARIANTS[runs] };
  }
  return chooseBoundary(ball, random);
}

export function noBallBoundary(ball: BallRow): 4 | 6 | undefined {
  if (ball.deliveryType !== 'no-ball' || ball.wicketDelta) return undefined;
  const runs = ball.batRuns ?? Number(/\+(\d+)$/.exec(ball.label)?.[1]);
  return runs === 4 || runs === 6 ? runs : undefined;
}

function OvalStadium() {
  return (
    <g stroke="#fff">
      <ellipse cx="108" cy="103" rx="94" ry="60" strokeWidth="2" opacity=".7" />
      <ellipse cx="108" cy="103" rx="82" ry="49" opacity=".5" />
      <ellipse cx="108" cy="103" rx="69" ry="39" strokeWidth="2" />
      <ellipse cx="108" cy="103" rx="56" ry="30" strokeDasharray="3 4" />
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
  const numberRef = useRef<SVGTextElement>(null);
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
      const reveal = clamp((progress - .35) / .45);
      numberRef.current?.setAttribute('opacity', String(reveal));
      numberRef.current?.setAttribute('transform', `translate(${-18 * (1 - reveal)} 0)`);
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
    <svg className="impact__art" viewBox={four ? '177 0 203 180' : '0 0 230 180'} overflow="visible" fill="none" aria-hidden="true">
      {four ? (
        <>
          <path d="M265 12 Q360 90 265 168 L180 168 L180 12Z" fill="#ffffff07" />
          <path d="M265 12 Q360 90 265 168" stroke="#ffbdca" strokeWidth="3.5" strokeDasharray="8 5" />
          <path d="M276 12 Q371 90 276 168" stroke="#ffbdca" strokeWidth="1" opacity=".25" />
          <path ref={routeRef} d={four.path} stroke="#fff" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />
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
          <path ref={routeRef} d={six!.path} stroke="#fff" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" mask={'url(#' + maskId + ')'} />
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
      <text ref={numberRef} x={four ? 184 : 12} y="129" textAnchor="middle" fill="white" fontFamily="Arial, sans-serif" fontSize="116" fontWeight="900">
        {variant.runs}
      </text>
    </svg>
  );
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function DotArt({ shot, progress }: { shot: DotShot; progress: number }) {
  const p = progress;
  let x = 20 + 98 * clamp(p * 1.5);
  let y = 92;
  let angle = -20;
  let dx = 0;
  let dy = 0;
  let pivot = 92;
  let route = 'M20 92H118';
  let marks = p > .66;
  let shadow: number | undefined;

  if (shot.id === 'block-bounce') {
    const swing = Math.pow(clamp((p - .19) / .24), 1.6);
    const rebound = clamp((p - .43) / .57);
    angle = -50 + 39 * swing;
    dx = 8 * (1 - swing);
    dy = 2 + 6 * swing;
    x = 20 + 98 * clamp(p / .43);
    route = 'M20 92H' + x;
    marks = p >= .43 && rebound < .15;
    if (p >= .43 && rebound < .42) {
      const fall = rebound / .42;
      x = 118 - 14 * fall;
      y = 92 + 40 * fall * fall;
      route = `M20 92H118 Q${118 - 7 * fall} ${92 + 8 * fall} ${x} ${y}`;
    } else if (rebound >= .42) {
      shadow = 104;
      const bounce = clamp((rebound - .42) / .44);
      x = 104 - 14 * bounce - 5 * clamp((rebound - .86) / .14);
      y = 132 - 11 * Math.sin(Math.PI * bounce);
      route = `M20 92H118 Q111 108 104 132 Q${104 - 7 * bounce} ${132 - 22 * bounce} ${x} ${y}`;
      if (rebound >= .86) route = 'M20 92H118 Q111 108 104 132 Q97 110 90 132 L' + x + ' 132';
    }
  } else if (shot.id === 'smother') {
    const swing = clamp((p - .15) / .41);
    const settle = clamp((p - .56) / .44);
    angle = -50 + 39 * Math.pow(swing, 1.6);
    dx = 7 * (1 - swing);
    dy = 5 + 14 * swing * swing * (3 - 2 * swing);
    x = 20 + 98 * clamp(p / .56) - 11 * settle;
    y = 112 + 20 * (1 - Math.pow(1 - settle, 2));
    route = p < .56 ? 'M20 112H' + x : `M20 112H118 Q112 119 ${x} ${y}`;
    marks = false;
    if (settle > .85) shadow = 107;
  } else if (shot.id === 'play-miss') {
    const initial = .19 / .42;
    const startAngle = -112 + 152 * initial * initial * (3 - 2 * initial);
    angle = startAngle + (40 - startAngle) * (.04 * p + .96 * Math.pow(p, 4.2));
    pivot = 46;
    dy = 20;
    x = 20 + 159 * clamp(p / .94);
    y = 102;
    route = 'M20 102H' + x;
    marks = false;
  }

  return (
    <svg className="impact__art" viewBox={shot.id === 'play-miss' ? '9 27 181 135' : '9 27 160 120'} fill="none" aria-hidden="true">
      <path d={route} stroke="white" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />
      <g transform={`translate(${dx} ${dy}) rotate(${angle} 130 ${pivot})`}>
        <rect x="126" y="56" width="12" height="60" rx="3" fill="white" />
        <rect x="129" y="40" width="6" height="20" rx="2" fill="#ffbdca" />
      </g>
      {shadow !== undefined && <ellipse cx={shadow} cy="139" rx="9" ry="2.5" fill="#ffbdca" opacity=".7" />}
      <g transform={`translate(${x} ${y})`}>
        <circle r="7" fill="white" />
        <path d="M-2 -5Q4 0 -2 5" stroke="#922039" strokeWidth="1.3" />
      </g>
      {marks && <path d="M116 77L110 69M112 101L103 107" stroke="#ffbdca" strokeWidth="2" />}
    </svg>
  );
}

function RunningArt({ runs, progress }: { runs: RunCount; progress: number }) {
  const distance = 104 * (runs % 2 ? progress : 1 - progress);
  const numberProgress = clamp((progress - .72) / .28);
  return (
    <svg className="impact__art" viewBox="0 0 190 180" fill="none" aria-hidden="true">
      <text
        x={100 + 10 * (1 - numberProgress)}
        y="129"
        textAnchor="middle"
        fill="white"
        fontFamily="Arial, sans-serif"
        fontSize="116"
        fontWeight="900"
        opacity={numberProgress}
      >
        {runs}
      </text>
      <g transform="translate(-51 6)">
        <rect x="65" y="13" width="60" height="138" rx="2" fill="#24191e" stroke="#ffbdca" strokeOpacity=".65" />
        <rect x="65" y="13" width="60" height="138" rx="2" fill="#ffffff08" />
        <path d="M50 30H140M50 134H140" stroke="#ffbdca" strokeWidth="2" />
        <path d="M83 134V30M108 30V134" stroke="white" strokeWidth="2" strokeDasharray="4 5" />
        <circle cx="83" cy={134 - distance} r="6.5" fill="white" />
        <circle cx="108" cy={30 + distance} r="6.5" fill="#ffbdca" />
      </g>
    </svg>
  );
}

function NoBallArt({ shot, progress, boundary }: { shot: NoBallShot; progress: number; boundary?: 4 | 6 | undefined }) {
  const maskId = useId();
  const ballProgress = boundary ? clamp(progress / .74) : progress;
  const numberProgress = clamp((progress - .74) / .26);
  const travel = 1 - Math.pow(1 - clamp(ballProgress / .52), 2);
  const reveal = clamp((ballProgress - .52) / .48);
  const circle = clamp((ballProgress - .52) / .27);
  const slash = clamp((ballProgress - .79) / .21);
  const x = 215 + 80 * travel;
  const cross = 'M-31 -31L31 31M-31 31L31 -31';
  const steeper = shot.id === 'steeper';

  return (
    <svg className="impact__art" viewBox={boundary ? '140 0 240 180' : '150 0 230 180'} fill="none" aria-hidden="true">
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="150" y="0" width="230" height="180">
          <rect x="150" width="230" height="180" fill="white" />
          {steeper ? (
            <path d="M-34 0H34" transform="translate(295 90) rotate(-60)" stroke="black"
              strokeWidth="16" strokeDasharray="68" strokeDashoffset={68 * (1 - clamp((slash * 92 - 12) / 68))} />
          ) : (
            <path d={cross} transform="translate(295 90)" stroke="black" strokeWidth="15"
              strokeLinecap="round" opacity={reveal} />
          )}
        </mask>
      </defs>
      {boundary && (
        <text
          x={313 + 12 * (1 - numberProgress)}
          y="130"
          textAnchor="middle"
          fill="white"
          fontFamily="Arial, sans-serif"
          fontSize="116"
          fontWeight="900"
          opacity={numberProgress}
        >
          {boundary}
        </text>
      )}
      <g transform={boundary ? 'translate(-54 0)' : undefined}>
        <g mask={`url(#${maskId})`}>
          {boundary && <circle cx="295" cy="90" r="51" fill="#24191e" opacity={reveal} />}
          <path d="M218 76H237M209 90H237M222 104H237" transform={`translate(${x - 295} 0)`}
            stroke="#ffbdca" strokeWidth="2" strokeLinecap="round" opacity={.6 * (1 - reveal)} />
          <g transform={`translate(${x} 90) rotate(${-160 + 132 * travel})`}>
            <circle r="34" fill="white" />
            <g stroke="#922039">
              <path d="M-7 -31Q13 0 -7 31M0 -31Q20 0 0 31" strokeWidth="1.8" />
              <path d="M0 -24h6M4 -16h6M7 -8h6M8 0h6M7 8h6M4 16h6M0 24h6" strokeWidth="1.4" />
            </g>
          </g>
        </g>
        {steeper ? (
          <>
            <circle cx="295" cy="90" r="46" stroke="white" strokeWidth="7" transform="rotate(-90 295 90)"
              strokeDasharray="289.03" strokeDashoffset={289.03 * (1 - circle)} />
            <path d="M-46 0H46" transform="translate(295 90) rotate(-60)" stroke="white"
              strokeWidth="10" strokeDasharray="92" strokeDashoffset={92 * (1 - slash)} />
          </>
        ) : (
          <path d={cross} transform="translate(295 90)" stroke="white" strokeWidth="7"
            strokeLinecap="round" opacity={reveal} />
        )}
      </g>
    </svg>
  );
}

function NaturalBounceWideArt({ shot, progress }: { shot: NaturalBounceWideShot; progress: number }) {
  const wideTrajectoryRef = useRef<SVGPathElement>(null);
  const trailRevealRef = useRef<SVGPathElement>(null);
  const cricketBallRef = useRef<SVGGElement>(null);
  const ballShadowRef = useRef<SVGEllipseElement>(null);
  const bounceMarkerRef = useRef<SVGEllipseElement>(null);
  const bounceDistanceAlongPathRef = useRef(0);

  useLayoutEffect(() => {
    const trajectory = wideTrajectoryRef.current;
    if (!trajectory || typeof trajectory.getTotalLength !== 'function') return;
    const pathLength = trajectory.getTotalLength();
    let closestDistanceToBounce = Infinity;
    for (let distance = 0; distance <= pathLength; distance += .25) {
      const point = trajectory.getPointAtLength(distance);
      const distanceToBounce = Math.hypot(point.x - 119, point.y - 139);
      if (distanceToBounce < closestDistanceToBounce) {
        closestDistanceToBounce = distanceToBounce;
        bounceDistanceAlongPathRef.current = distance;
      }
    }
    const bouncePoint = trajectory.getPointAtLength(bounceDistanceAlongPathRef.current);
    bounceMarkerRef.current?.setAttribute('cx', String(bouncePoint.x));
    bounceMarkerRef.current?.setAttribute('cy', String(bouncePoint.y));
  }, []);

  useLayoutEffect(() => {
    const trajectory = wideTrajectoryRef.current;
    if (!trajectory || typeof trajectory.getTotalLength !== 'function') return;
    const pathLength = trajectory.getTotalLength();
    const bounceDistance = bounceDistanceAlongPathRef.current;
    const bounceContactStart = .505;
    const bounceContactEnd = .635;
    const distance = progress < bounceContactStart
      ? (bounceDistance - 5) * progress / bounceContactStart
      : progress < bounceContactEnd
        ? bounceDistance - 5 + 10 * (progress - bounceContactStart) / (bounceContactEnd - bounceContactStart)
        : bounceDistance + 5 + (pathLength - bounceDistance - 5) * (progress - bounceContactEnd) / (1 - bounceContactEnd);
    const point = trajectory.getPointAtLength(distance);
    const normalizedDistanceFromBounce = (distance - bounceDistance) / pathLength;
    const ballLift = progress === 1 ? 0 : normalizedDistanceFromBounce < 0
      ? .23 * clamp(-normalizedDistanceFromBounce / .35)
      : .23 * Math.sin(Math.PI * clamp(normalizedDistanceFromBounce / .36));
    const ballSquash = .13 * clamp(1 - Math.abs(normalizedDistanceFromBounce) / .035);

    trailRevealRef.current?.setAttribute('stroke-dashoffset', String(1 - distance / pathLength));
    cricketBallRef.current?.setAttribute('transform',
      `translate(${point.x} ${point.y}) scale(${1 + ballLift + ballSquash * .5} ${1 + ballLift - ballSquash}) rotate(${progress * 240})`);
    ballShadowRef.current?.setAttribute('cx', String(point.x + ballLift * 30));
    ballShadowRef.current?.setAttribute('cy', String(point.y + ballLift * 26));
    ballShadowRef.current?.setAttribute('opacity', progress === 1 ? '0' : '.4');
    bounceMarkerRef.current?.setAttribute('opacity', distance >= bounceDistance ? '.7' : '0');
  }, [progress]);

  const wideTrajectoryPath = 'M100 250Q111 164 130 96Q135 77 139 63';
  const trailMaskId = useId();
  return (
    <svg className="impact__art" viewBox="0 0 200 280" fill="none" aria-hidden="true">
      <rect x="40" y="20" width="120" height="240" rx="4" stroke="#ffbdca" strokeWidth="1.8" opacity=".6" />
      <path d="M20 49H180M20 231H180" stroke="#ffbdca" strokeWidth="3" />
      <g transform={shot.direction === 'left' ? 'translate(200 0) scale(-1 1)' : undefined}>
        <defs>
          <mask id={trailMaskId}>
            <path ref={trailRevealRef} d={wideTrajectoryPath} pathLength="1" stroke="white" strokeWidth="4" strokeDasharray="1 1" />
          </mask>
        </defs>
        <path ref={wideTrajectoryRef} d={wideTrajectoryPath} />
        <path d={wideTrajectoryPath} stroke="white" strokeWidth="2.8" strokeDasharray="7 6" strokeLinecap="round" mask={`url(#${trailMaskId})`} />
        <ellipse ref={bounceMarkerRef} cx="119" cy="139" rx="6" ry="3" fill="#ffbdca" opacity=".7" />
        <ellipse ref={ballShadowRef} rx="8" ry="5" fill="#310b18" opacity="0" />
        <g ref={cricketBallRef} transform="translate(139 63) rotate(240)">
          <circle r="10" fill="white" />
          <path d="M-3 -8Q7 0 -3 8" stroke="#922039" strokeWidth="1.8" />
        </g>
      </g>
    </svg>
  );
}

function AngledPitchWideArt({ shot, progress }: { shot: AngledPitchWideShot; progress: number }) {
  const pathRef = useRef<SVGPathElement>(null);
  const ballRef = useRef<SVGGElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const [bounceX, bounceY] = shot.bounce;
  const bounceProgress = useRef(1);

  useLayoutEffect(() => {
    const path = pathRef.current;
    if (!path || typeof path.getTotalLength !== 'function') return;
    const length = path.getTotalLength();
    let nearest = Infinity;
    for (let distance = 0; distance <= length; distance += .25) {
      const point = path.getPointAtLength(distance);
      const offset = Math.hypot(point.x - bounceX, point.y - bounceY);
      if (offset < nearest) {
        nearest = offset;
        bounceProgress.current = distance / length;
      }
    }
  }, [bounceX, bounceY, shot.path]);

  useLayoutEffect(() => {
    const path = pathRef.current;
    if (!path || typeof path.getTotalLength !== 'function') return;
    const distance = progress * path.getTotalLength();
    const point = path.getPointAtLength(distance);
    let trail = 'M63 0';
    for (let step = 1.5; step < distance; step += 1.5) {
      const sample = path.getPointAtLength(step);
      trail += `L${sample.x} ${sample.y}`;
    }
    trailRef.current?.setAttribute('d', `${trail}L${point.x} ${point.y}`);
    ballRef.current?.setAttribute('transform', `translate(${point.x} ${point.y}) rotate(${progress * 270})`);
  }, [progress, shot.path]);

  return (
    <svg className="impact__art" viewBox="0 -10 190 166" fill="none" aria-hidden="true">
      <path d="M43 30L83 22L148 132L72 147Z" fill="#ffffff0c" stroke="#ffbdca" strokeOpacity=".65" />
      <path d="M44 46L94 36M57 132L151 113" stroke="white" strokeWidth="1.7" opacity=".8" />
      <path d="M57 27V12M63 26V11M69 25V10M56 11L70 9" stroke="#ffbdca" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M99 142V113M110 139.5V110.5M121 137V108" stroke="white" strokeWidth="3" strokeLinecap="round" />
      <path d="M98 111L122 106" stroke="#ffbdca" strokeWidth="2.5" />
      <path ref={pathRef} d={shot.path} />
      <path ref={trailRef} d={shot.path} stroke="white" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />
      <ellipse cx={bounceX} cy={bounceY + 7} rx="8" ry="2.5" fill="#ffbdca" opacity={progress >= bounceProgress.current ? .7 : 0} />
      <g ref={ballRef} transform={`translate(157 ${shot.id === 'early-deviation' ? 113 : 111}) rotate(270)`}>
        <circle r="7.5" fill="white" />
        <path d="M-2 -5Q4 0 -2 5" stroke="#922039" strokeWidth="1.3" />
      </g>
    </svg>
  );
}

function WicketArt({ shot, progress }: { shot: WicketShot; progress: number }) {
  const uprooted = shot.id === 'off-stump-uprooted';
  const contactX = uprooted ? 142 : 126;
  const startY = uprooted ? 89 : 95;
  const approach = clamp(progress / .53);
  const release = clamp((progress - .53) / .47);
  const swing = 1 - Math.pow(1 - release, 3);
  const lift = Math.sin(Math.PI * release * .9);
  const x = 16 + (contactX - 16) * approach + 40 * release;
  const y = startY + 14 * release;
  const trail = progress < .53 ? `M16 ${startY}H${x}` : `M16 ${startY}H${contactX}L${x} ${y}`;

  return (
    <svg className="impact__art impact__art--wicket" viewBox={uprooted ? '5 10 241 134' : '5 10 215 134'} fill="none" aria-hidden="true">
      <path d="M90 139H173" stroke="#ffbdca" strokeWidth="1.5" opacity=".55" />
      <path d={trail} stroke="white" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />
      <g fill="white">
        <rect x="111.5" y="62" width="5" height="76" rx="1.5" />
        <rect x="-2.5" y="-76" width="5" height="76" rx="1.5"
          transform={uprooted ? 'translate(128 138)' : `translate(${128 + 12 * swing} ${138 - 5 * swing}) rotate(${78 * swing})`} />
        <rect x="-2.5" y="-76" width="5" height="76" rx="1.5"
          transform={uprooted ? `translate(${142 + 25 * swing} ${138 - 34 * lift}) rotate(${95 * swing})` : `translate(142 138) rotate(${8 * swing})`} />
      </g>
      <g fill="#ffbdca">
        <rect x="-7" y="-1.7" width="14" height="3.4" rx="1.5"
          transform={`translate(${121 - 27 * swing} ${59 - 37 * lift + 16 * release}) rotate(${-115 * swing})`} />
        <rect x="-7" y="-1.7" width="14" height="3.4" rx="1.5"
          transform={`translate(${135 + 31 * swing} ${59 - 45 * lift + 21 * release}) rotate(${140 * swing})`} />
      </g>
      <g transform={`translate(${x} ${y}) rotate(${progress * 280})`}>
        <circle r="7.5" fill="white" />
        <path d="M-2 -5Q4 0 -2 5" stroke="#922039" strokeWidth="1.3" />
      </g>
      {release > 0 && release < .25 && (
        <path d="M-10 -12L-16 -19M-13 7L-21 10M8 -12L14 -19M12 8L20 13"
          transform={`translate(${contactX} 95)`} stroke="#ffbdca" strokeWidth="2" opacity={1 - release * 4} />
      )}
    </svg>
  );
}

export function MotionArt({ variant, animate, boundary }: { variant: MotionVariant; animate: boolean; boundary?: 4 | 6 | undefined }) {
  const [progress, setProgress] = useState(1);
  useLayoutEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!animate || motion?.matches) {
      setProgress(1);
      return;
    }
    let frame = 0;
    let start: number | undefined;
    function tick(now: number) {
      start ??= now;
      const next = motion?.matches ? 1 : clamp((now - start) / BOUNDARY_DURATION);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    }
    setProgress(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate]);

  if (variant.runs === 'wide') {
    return 'direction' in variant.shot
      ? <NaturalBounceWideArt shot={variant.shot} progress={progress} />
      : <AngledPitchWideArt shot={variant.shot} progress={progress} />;
  }
  if (variant.runs === 'wicket') return <WicketArt shot={variant.shot} progress={progress} />;
  if (variant.runs === 'no-ball') return <NoBallArt shot={variant.shot} progress={progress} boundary={boundary} />;
  return variant.runs === 0
    ? <DotArt shot={variant.shot} progress={progress} />
    : <RunningArt runs={variant.runs} progress={progress} />;
}

