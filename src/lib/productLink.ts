/**
 * A product's public address: /p/hp-laptop-8-gb-ram-3f2a91c0. The name part
 * is for people and search engines; the id part keeps two products with one
 * name apart. Set once when the product is listed and kept when it is
 * renamed, so shared links keep working. Migration
 * 20261215170000_product_slugs fills it in the same way for older products.
 */
export function productSlug(name: string, id: string): string {
  const words =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "product";
  return `${words}-${id.slice(0, 8)}`;
}

/** Link to a product page. Products without a slug yet are reached by id. */
export function productHref(product: { id: string; slug?: string | null }): string {
  return `/p/${product.slug || product.id}`;
}
