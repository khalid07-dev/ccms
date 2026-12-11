// Responsive image delivery (modern technique): the slider, course and
// branch images ship in several widths, in AVIF where the browser
// supports it with WebP as fallback, so phones download a small file and
// desktops the large one. Variant files are downscales of the current
// WebP masters at the same visual quality — never a heavier
// re-compression. URLs without generated variants (CMS uploads, external
// URLs) return null and render as a plain <img>.

const SLIDER_WIDTHS = [768, 1280, 1920];
const COURSE_WIDTHS = [640, 960, 1280];
const BRANCH_WIDTHS = [900, 1800];

function widthsFor(url: string): number[] | null {
  if (!url.startsWith("/images/")) return null;
  if (url.includes("/slider-")) return SLIDER_WIDTHS;
  if (url.includes("/courses/")) return COURSE_WIDTHS;
  if (url.includes("branch-hero")) return BRANCH_WIDTHS;
  return null;
}

function baseOf(url: string): string {
  return url.replace(/\.(webp|avif)$/, "");
}

/** srcset for one format, or null when no variants exist for this URL.
 *  The largest width reuses the master file itself for WebP. */
export function srcSetFor(url: string, ext: "webp" | "avif"): string | null {
  const widths = widthsFor(url);
  if (!widths) return null;
  const max = Math.max(...widths);
  const base = baseOf(url);
  return widths
    .map((w) =>
      w === max
        ? ext === "webp"
          ? `${url} ${w}w`
          : `${base}-${w}.${ext} ${w}w`
        : `${base}-${w}.${ext} ${w}w`,
    )
    .join(", ");
}
