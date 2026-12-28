import type { Grip, GripCategory, HandSide } from '../db/index.js';
import { isValidGripImageDataUrl } from '../lib/gripImage.js';
import customHoldImg from '../assets/grips/custom-hold.jpg';
import halfCrimpImg from '../assets/grips/half-crimp.jpg';
import oneArmHangImg from '../assets/grips/one-arm-hang.jpg';
import openHandImg from '../assets/grips/open-hand.jpg';
import pinchBlockImg from '../assets/grips/pinch-block.jpg';
import threeFingerDragImg from '../assets/grips/three-finger-drag.jpg';

export interface GripVisualMeta {
  src: string;
  alt: string;
  cue: string;
  shortLabel: string;
}

export const GRIP_VISUAL_META: Record<GripCategory, GripVisualMeta> = {
  crimp: {
    src: halfCrimpImg,
    alt: 'Pega Half Crimp com quatro dedos flexionados em 90 graus na borda de madeira',
    cue: '4 dedos em 90° na borda · polegar solto',
    shortLabel: 'Half Crimp',
  },
  pinch: {
    src: pinchBlockImg,
    alt: 'Pega Pinch Block com polegar oposto aos quatro dedos comprimindo o bloco de madeira',
    cue: 'Polegar oposto aos 4 dedos · compressão lateral',
    shortLabel: 'Pinch Block',
  },
  open: {
    src: openHandImg,
    alt: 'Pega Open Hand com quatro dedos estendidos apoiados na borda de madeira',
    cue: '4 dedos estendidos · falange distal na borda',
    shortLabel: 'Open Hand',
  },
  drag: {
    src: threeFingerDragImg,
    alt: 'Pega Three-Finger Drag com indicador, médio e anelar na borda e mindinho recolhido',
    cue: 'Indicador, médio e anelar · mindinho recolhido',
    shortLabel: '3-Finger Drag',
  },
  'one-arm': {
    src: oneArmHangImg,
    alt: 'Puxada unilateral One-Arm Hang em bloco de madeira suspenso por um braço',
    cue: 'Tração unilateral concentrada em 1 braço',
    shortLabel: 'One-Arm',
  },
  custom: {
    src: customHoldImg,
    alt: 'Agarra personalizada com mão apoiada em bloco abaulado de madeira',
    cue: 'Agarra personalizada · posicione conforme o bloco',
    shortLabel: 'Agarra',
  },
};

export function getGripVisualMeta(category: GripCategory): GripVisualMeta {
  return GRIP_VISUAL_META[category] ?? GRIP_VISUAL_META.custom;
}

export function resolveGripImageSource(
  category: GripCategory,
  imageDataUrl?: string,
): { src: string; isCustomPhoto: boolean; meta: GripVisualMeta } {
  const meta = getGripVisualMeta(category);
  if (isValidGripImageDataUrl(imageDataUrl)) {
    return {
      src: imageDataUrl.trim(),
      isCustomPhoto: true,
      meta,
    };
  }
  return {
    src: meta.src,
    isCustomPhoto: false,
    meta,
  };
}

export type GripVisualSize = 'xs' | 'sm' | 'md' | 'lg' | 'banner';

const SIZE_CLASSES: Record<GripVisualSize, string> = {
  xs: 'h-9 w-12',
  sm: 'h-11 w-[58px]',
  md: 'h-14 w-[74px]',
  lg: 'h-20 w-[106px] sm:h-24 sm:w-32',
  banner: 'aspect-[4/3] w-full',
};

const HAND_BADGE_LABELS: Record<HandSide, string> = {
  left: 'E',
  right: 'D',
  both: '2M',
};

export interface GripIllustrationProps {
  grip?: Pick<Grip, 'name' | 'category' | 'imageDataUrl'>;
  category?: GripCategory;
  imageDataUrl?: string;
  name?: string;
  hand?: HandSide;
  size?: GripVisualSize;
  active?: boolean;
  showHandBadge?: boolean;
  className?: string;
}

export function GripIllustration({
  grip,
  category,
  imageDataUrl,
  name,
  hand,
  size = 'md',
  active = false,
  showHandBadge = false,
  className = '',
}: GripIllustrationProps) {
  const resolvedCategory: GripCategory = grip?.category ?? category ?? 'custom';
  const resolvedImageUrl = grip?.imageDataUrl ?? imageDataUrl;
  const resolvedName = grip?.name ?? name;
  const { src, isCustomPhoto, meta } = resolveGripImageSource(resolvedCategory, resolvedImageUrl);

  // Mirror default right-hand anatomical illustrations when displaying Left hand
  const mirrorLeftHand = !isCustomPhoto && hand === 'left';
  const altText = resolvedName ? `${resolvedName}: ${meta.alt}` : meta.alt;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-sm border bg-[var(--bg-recessed)] ${
        active ? 'border-[var(--zone-gold)]/70' : 'border-[var(--border-hairline)]'
      } ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={src}
        alt={altText}
        loading="lazy"
        decoding="async"
        className={`h-full w-full object-cover ${mirrorLeftHand ? '-scale-x-100' : ''}`}
      />
      {showHandBadge && hand && (
        <span
          aria-hidden="true"
          className={`absolute bottom-1 right-1 rounded-xs px-1.5 py-0.5 font-scoreboard text-[11px] font-bold leading-none uppercase tracking-wider ${
            active
              ? 'bg-[var(--zone-gold)] text-[var(--zone-gold-ink)]'
              : 'border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 text-[var(--ink-primary)]'
          }`}
        >
          {HAND_BADGE_LABELS[hand]}
        </span>
      )}
    </div>
  );
}
