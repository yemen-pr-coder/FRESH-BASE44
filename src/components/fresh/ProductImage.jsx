import { useState } from "react";
import { Image } from "@/components/ui/image";
import { CATEGORY_EMOJI_BY_ID, DEFAULT_CATEGORY_EMOJI } from "@/lib/categoryMeta";
import { cn } from "@/lib/utils";
import { resolveMediaUrl } from "@/lib/mediaUrl";

// Category emoji used when a product photo fails to load, so a broken URL
// renders as an intentional branded tile instead of an empty box.
const EMOJI_BY_CATEGORY = CATEGORY_EMOJI_BY_ID;

/**
 * Product image with a graceful branded fallback. Wraps the shared <Image>
 * (which already retries the original before its generic fallback); only when
 * that final fallback would fire do we swap to a tinted emoji tile keyed to the
 * product's category.
 *
 * Images below the fold load lazily and decode off the main thread; the hero
 * and first-row images can opt into eager loading with `loading="eager"`.
 */
export function ProductImage({
  product,
  className,
  alt,
  loading = "lazy",
  decoding = "async",
  fetchPriority,
}) {
  const [errored, setErrored] = useState(false);

  if (errored) {
    return (
      <div
        className={cn("grid place-items-center bg-muted text-foreground/70", className)}
        aria-label={alt || product.name}
        role="img"
      >
        <span className="text-5xl select-none" aria-hidden="true">
          {EMOJI_BY_CATEGORY[product.categoryId] || DEFAULT_CATEGORY_EMOJI}
        </span>
      </div>
    );
  }

  return (
    <Image
      src={resolveMediaUrl(product.image)}
      alt={alt || product.name}
      className={className}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      onError={() => setErrored(true)}
    />
  );
}