import React from 'react';
import { MountNode, Sex, SpeciesId } from '../../types/breeding';
import { useI18n } from '../../i18n';
import { DofusAssetIcon } from './DofusAssetIcon';
import { SexIcon } from './SexIcon';

export function getMountAssetUrl(species: SpeciesId, nodeId: string): string {
  return `/assets/dofus/mounts/${species}/${nodeId}.png`;
}

export const MountIcon: React.FC<{
  node: MountNode;
  sizeClass?: string;
  px?: number;
}> = ({ node, sizeClass = 'h-5 w-5', px = 20 }) => {
  const isBicolor = node.colors.length === 2;
  const swatchStyle: React.CSSProperties = isBicolor
    ? {
        background: `linear-gradient(135deg, ${node.colors[0]} 0%, ${node.colors[0]} 49%, ${node.colors[1]} 51%, ${node.colors[1]} 100%)`,
      }
    : {
        backgroundColor: node.colors[0],
      };

  return (
    <DofusAssetIcon
      src={getMountAssetUrl(node.species, node.id)}
      alt=""
      size={px}
      className={sizeClass}
      fallback={
        <span
          className={`${sizeClass} inline-block shrink-0 rounded-full ring-1 ring-white/25 shadow-inner`}
          style={swatchStyle}
          aria-hidden="true"
        />
      }
    />
  );
};

interface MountBadgeProps {
  node: MountNode;
  sex?: Sex;
  showGen?: boolean;
  compact?: boolean;
  variant?: 'pill' | 'plain';
  starred?: boolean;
  onClick?: () => void;
}

export const MountBadge: React.FC<MountBadgeProps> = ({
  node,
  sex,
  showGen = true,
  compact = false,
  variant = 'pill',
  starred = false,
  onClick,
}) => {
  const { getMountName, formatStats, t } = useI18n();
  const displayName = getMountName(node);
  const displayStats = node.stats.map((s) => formatStats(s)).join(' · ');
  const Wrapper = onClick ? 'button' : 'span';

  const variantClasses =
    variant === 'plain'
      ? `inline-flex max-w-full min-w-0 items-center gap-2 text-zinc-100 ${
          compact ? 'text-xs font-medium' : 'text-sm font-semibold'
        } ${onClick ? 'cursor-pointer rounded-md px-1 py-0.5 transition hover:text-amber-300' : ''}`
      : `inline-flex max-w-full min-w-0 items-center gap-2 rounded-md border border-white/10 bg-[#1a1d24] text-zinc-100 ${
          compact ? 'px-2 py-0.5 text-xs font-medium' : 'px-2.5 py-1 text-sm font-medium'
        } ${onClick ? 'cursor-pointer transition hover:border-amber-400/60 hover:bg-zinc-800' : ''}`;

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      title={`${displayName} (G${node.generation}) — ${displayStats}`}
      className={variantClasses}
    >
      <MountIcon
        node={node}
        sizeClass={compact ? 'h-7 w-7' : 'h-9 w-9'}
        px={compact ? 28 : 36}
      />
      {showGen && (
        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-xs font-bold text-zinc-300">
          G{node.generation}
        </span>
      )}
      <span className="truncate">{displayName}</span>
      {sex && (
        <span
          aria-label={sex === 'M' ? t('sex.male') : t('sex.female')}
          className={`ml-0.5 inline-flex items-center justify-center rounded px-1.5 py-0.5 leading-none ${
            sex === 'M'
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
              : 'bg-pink-500/20 text-pink-300 ring-1 ring-pink-400/40'
          }`}
        >
          <SexIcon sex={sex} className="h-3.5 w-3.5" />
        </span>
      )}
      {starred && (
        <span className="text-amber-300" title={t('common.missingAchievementStar')}>
          ★
        </span>
      )}
    </Wrapper>
  );
};

