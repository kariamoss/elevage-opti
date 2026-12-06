import React from 'react';
import { Mars, Venus } from 'lucide-react';
import { Sex } from '../../types/breeding';

interface SexIconProps {
  sex: Sex;
  className?: string;
  strokeWidth?: number;
  title?: string;
}

/**
 * Crisp vector icon for mount sex (Mars / Venus) replacing inconsistent OS Unicode glyphs.
 */
export const SexIcon: React.FC<SexIconProps> = ({
  sex,
  className = 'h-3.5 w-3.5',
  strokeWidth = 2.25,
  title,
}) => {
  const Icon = sex === 'M' ? Mars : Venus;

  if (title) {
    return (
      <span className="inline-flex shrink-0 items-center" title={title}>
        <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />
      </span>
    );
  }

  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
};
