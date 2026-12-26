import { BRAND } from '@shared/brand';
import appIcon from '../assets/icon.png';

export function BrandMark({ stacked = false }: { stacked?: boolean }) {
  return (
    <>
      <img className="brand-logo" src={appIcon} alt="" draggable={false} />
      <span className={`brand-wordmark${stacked ? ' is-stacked' : ''}`}>
        <b>{BRAND.name}</b>
        <span>{BRAND.latin}</span>
      </span>
    </>
  );
}
