import React, { useEffect, useState } from 'react';

interface DofusAssetIconProps {
  src: string;
  alt: string;
  size?: number;
  className?: string;
  fallback?: React.ReactNode;
}

/**
 * Renders a static self-hosted Dofus 3.7 asset with clean aspect preservation
 * and an automatic fallback on load error so no broken image icon ever appears.
 */
export const DofusAssetIcon: React.FC<DofusAssetIconProps> = ({
  src,
  alt,
  size = 28,
  className = '',
  fallback = null,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain select-none ${className}`}
    />
  );
};
