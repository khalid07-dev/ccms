import { srcSetFor } from "../lib/responsiveImages";

type Props = {
  src: string;
  alt: string;
  className?: string;
  sizes: string;
  eager?: boolean;
};

/** <picture> with AVIF first and WebP fallback, using the generated width
 *  variants when they exist for this URL; a plain <img> otherwise. The
 *  <picture> wrapper uses display:contents so the <img> keeps its layout
 *  classes exactly as before — no layout, route or visible change. */
export function ResponsivePicture({ src, alt, className, sizes, eager = false }: Props) {
  const avif = srcSetFor(src, "avif");
  const webp = srcSetFor(src, "webp");
  if (!avif && !webp) {
    return <img src={src} alt={alt} className={className} loading={eager ? undefined : "lazy"} decoding="async" />;
  }
  return (
    <picture className="contents">
      {avif && <source type="image/avif" srcSet={avif} sizes={sizes} />}
      {webp && <source type="image/webp" srcSet={webp} sizes={sizes} />}
      <img src={src} alt={alt} className={className} loading={eager ? undefined : "lazy"} decoding="async" />
    </picture>
  );
}
