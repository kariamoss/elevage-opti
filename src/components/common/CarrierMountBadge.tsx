import React from 'react';
import { MountNode, Sex } from '../../types/breeding';
import { useI18n } from '../../i18n';
import { MountBadge, MountIcon } from './MountBadge';

interface CarrierMountBadgeProps {
  g1Node: MountNode | null | undefined;
  g9Node: MountNode;
  sex?: Sex;
  compact?: boolean;
}

/**
 * Faithful carrier visual badge: displays the actual G1 duplication mount sprite/name
 * paired with a distinct amber `Porteuse · [mini sprite G9] [Nom G9]` pill.
 */
export const CarrierMountBadge: React.FC<CarrierMountBadgeProps> = ({
  g1Node,
  g9Node,
  sex,
  compact = true,
}) => {
  const { getMountName, t } = useI18n();
  const g9Name = getMountName(g9Node);
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
      {g1Node ? (
        <MountBadge node={g1Node} sex={sex} compact={compact} />
      ) : (
        <span className="rounded border border-white/10 bg-[#1a1d24] px-2 py-0.5 font-mono text-xs font-semibold text-zinc-200">
          G1
        </span>
      )}
      <span
        title={t('common.carrierTitle', { name: g9Name })}
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-200"
      >
        <span>{t('common.carrier')} ·</span>
        <MountIcon node={g9Node} sizeClass="h-4 w-4" px={16} />
        <span className="truncate">{g9Name}</span>
      </span>
    </span>
  );
};
