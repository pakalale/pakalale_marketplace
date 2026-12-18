"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Chip, ChipRow, EmptyState, Button } from "@/components/pk";
import { plural } from "@/lib/format";
import { ProductBrowser } from "./ProductBrowser";
import { InnerBars, PageHead, categoryIcon, useSignedInCustomer } from "./shared";

interface CategoryViewProps {
  name: string;
  slug: string;
  top: { name: string; slug: string };
  siblings: { name: string; slug: string }[];
}

export function CategoryView({ name, slug, top, siblings }: CategoryViewProps) {
  const signedIn = useSignedInCustomer();
  const router = useRouter();
  const Icon = categoryIcon(top.slug);
  const chips =
    siblings.length > 0 ? (
      <ChipRow label={`${top.name} categories`} className="px-4 lg:px-0">
        {/* Chips are buttons, so they navigate rather than sit inside a link. */}
        <Chip selected={slug === top.slug} onClick={() => router.push(`/c/${top.slug}`)}>
          All {top.name.toLowerCase()}
        </Chip>
        {siblings.map((s) => (
          <Chip key={s.slug} selected={slug === s.slug} onClick={() => router.push(`/c/${s.slug}`)}>
            {s.name}
          </Chip>
        ))}
      </ChipRow>
    ) : null;

  return (
    <>
      <InnerBars title={name} backHref="/search" />
      <div className="flex flex-col gap-3 pb-6 pt-3 lg:gap-4 lg:px-6 lg:pt-6">
        <ProductBrowser
          base={{ category: slug }}
          sorts={["newest", "price_asc", "price_desc"]}
          summary={(r) => `${plural(r.total, "product")} · ${plural(r.shopCount, "shop")}`}
          head={({ summary, sort }) => (
            <PageHead
              crumbs={
                <nav aria-label="Breadcrumb" className="text-caption text-ink-muted">
                  <Link href={signedIn ? "/customer" : "/"} className="text-ink underline">
                    Home
                  </Link>
                  {slug !== top.slug && (
                    <>
                      {" · "}
                      <Link href={`/c/${top.slug}`} className="text-ink underline">
                        {top.name}
                      </Link>
                    </>
                  )}
                  {" · "}
                  <span aria-current="page">{name}</span>
                </nav>
              }
              title={name}
              summary={summary}
              action={sort}
            />
          )}
          chips={chips}
          empty={
            <EmptyState icon={Icon} title={`No ${name.toLowerCase()} listed yet`} action={<Button href="/search">Search everything</Button>}>
              When shops add products here, they show up on this page.
            </EmptyState>
          }
        />
      </div>
    </>
  );
}
