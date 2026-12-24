"use client";

import { useState, type ReactNode } from "react";
import { Icons } from "@/components/icons";
import { formatMoney } from "@/lib/format";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { FocusPicker } from "@/components/shop/ShopComposer";
import { NeedsCard, SalesCard, SetupCard, ShopPostBox, StatTiles, TrendingCard, type ShopHomeData } from "@/components/shop/ShopHomeSections";
import {
  Avatar,
  Banner,
  BottomNav,
  Button,
  CartLine,
  CartShopHeader,
  ChatBubble,
  ChatContextCard,
  ChatDay,
  ChatSystemLine,
  ChatThread,
  Checkbox,
  Chip,
  ChipRow,
  Composer,
  Cover,
  Dialog,
  EmptyState,
  FeedList,
  FeedPost,
  FeedPostSkeleton,
  IconButton,
  List,
  ListHeading,
  ListRow,
  ListRowSkeleton,
  LogoSlot,
  MarketCard,
  Menu,
  OptionCard,
  OrderCard,
  OrderStatusPill,
  OrderTimeline,
  OrderTracker,
  PICKUP_STEPS,
  DELIVERY_STEPS,
  PhoneField,
  Price,
  ProductCard,
  ProductCardSkeleton,
  ProductGrid,
  QuantityStepper,
  Radio,
  RailSection,
  Rating,
  SearchField,
  SegmentedControl,
  SheetOrDialog,
  ShopCard,
  Sidebar,
  StatusPill,
  StockLabel,
  Switch,
  Table,
  Tabs,
  TextArea,
  TextField,
  TopBar,
  VerifiedTick,
  navItems,
  showToast,
  type DesignOrderStatus,
  type FeedPostData,
  type ProductCardData,
} from "@/components/pk";

/* Sample data only: none of this is read from or written to the database. */
const hour = 60 * 60 * 1000;
const now = Date.now();

const products: ProductCardData[] = [
  { id: "p1", name: "Chitenge fabric, 6 yards", price: 180, stock: 12, shopName: "Mwila Fabrics", marketName: "Soweto Market", rating: 4.6, reviewCount: 23, href: "#" },
  { id: "p2", name: "Rechargeable lamp", price: 249.5, wasPrice: 320, stock: 3, shopName: "Bright Electricals", marketName: "Comesa Market", href: "#" },
  { id: "p3", name: "Kapenta, 1 kg", price: 95, stock: 0, shopName: "Lake Fresh", marketName: "Soweto Market", rating: 4.1, reviewCount: 8, href: "#" },
  { id: "p4", name: "Phone screen repair", price: 350, stock: 0, isService: true, shopName: "FixIt Kabwata", href: "#" },
];

const posts: FeedPostData[] = [
  {
    id: "f1",
    kind: "promo",
    author: { name: "Bright Electricals", isShop: true, verified: true },
    marketName: "Comesa Market",
    createdAt: new Date(now - 2 * hour),
    text: "Load-shedding special on rechargeable lamps this week. Six hours of light on one charge, and we test every lamp before it leaves the stall.",
    product: { name: "Rechargeable lamp", price: 249.5, wasPrice: 320, stock: 3, href: "#", endsAt: new Date(now + 3 * 24 * hour) },
    likes: 14,
    comments: 3,
    href: "#",
  },
  {
    id: "f2",
    kind: "looking_for",
    author: { name: "Chanda Mulenga", isShop: false },
    createdAt: new Date(now - 26 * hour),
    text: "Looking for a second-hand school uniform, size 10, near Matero.",
    likes: 2,
    comments: 5,
    href: "#",
  },
];

/** A drawn stand-in for a photo of this size, with a circle where the product would be. */
function samplePhoto(width: number, height: number, colour: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${colour}"/><circle cx="50%" cy="40%" r="${Math.min(width, height) / 4}" fill="#fff" fill-opacity=".35"/><text x="50%" y="40%" fill="#fff" font-size="${Math.min(width, height) / 12}" font-family="sans-serif" text-anchor="middle">${width} × ${height}</text></svg>`;
  return { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, width, height, colour };
}

const tall = samplePhoto(1080, 1920, "#7c3aed");
const square = samplePhoto(1080, 1080, "#0e7490");
const landscape = samplePhoto(1600, 1200, "#be185d");
const panorama = samplePhoto(6000, 1500, "#b45309");
// A product near the top of a tall photo, and a cut-out with no background.
const topProduct = (() => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="100%" height="100%" fill="#047857"/><circle cx="540" cy="260" r="180" fill="#ffc531"/><text x="540" y="275" font-size="64" font-family="sans-serif" text-anchor="middle" fill="#1a1405">product</text></svg>`;
  return { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, width: 1080, height: 1920, colour: "#047857" };
})();
const cutOut = (() => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><path d="M300 200h400l100 150-100 50v400H300V400l-100-50z" fill="#be185d"/></svg>`;
  return { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, width: 1000, height: 1000, colour: null, hasAlpha: true };
})();

/** Every photo layout a post can have. */
const photoPosts: FeedPostData[] = [
  { name: "Tall photo, shown 4:5", photos: [tall] },
  { name: "Landscape photo, its own shape", photos: [landscape] },
  { name: "Panorama, shown 1.91:1", photos: [panorama] },
  { name: "Two photos", photos: [tall, square] },
  { name: "Three photos", photos: [tall, square, landscape] },
  { name: "Three photos, wide one first", photos: [landscape, square, tall] },
  { name: "Seven photos", photos: [square, tall, landscape, panorama, square, tall, landscape] },
  { name: "Panorama, shown whole (Show whole photos)", photos: [{ ...panorama, showWhole: true }] },
  { name: "Tall photo, shown whole", photos: [{ ...tall, showWhole: true }] },
  { name: "Tall photo, product near the top, no focus set", photos: [topProduct] },
  { name: "Same photo, seller tapped the product", photos: [{ ...topProduct, focus: [0.5, 0.135] as [number, number] }] },
  { name: "Cut-out with no background", photos: [cutOut] },
  { name: "Photo that doesn't load", photos: [{ url: "/missing-photo.jpg", width: 1600, height: 1200 }] },
].map(({ name, photos }, i) => ({
  id: `shape-${i}`,
  kind: i % 2 ? "promo" : "new_arrival",
  author: { name: "Chanda Fashions", isShop: true, verified: true },
  marketName: "Soweto Market",
  createdAt: new Date(now - 3 * hour),
  text: name,
  photos,
  product: { name: "Chitenge wrap dress", price: 280, wasPrice: i % 2 ? 350 : null, stock: 12, href: "#", endsAt: i % 2 ? new Date(now + 3 * 24 * hour) : null },
  likes: 48,
  comments: 12,
  href: "#",
}));

// Sample figures for the seller home cards: only for this page.
const shopHome: ShopHomeData = {
  shop: { id: "s1", name: "Bed Rose", logo: null, verified: true, marketName: "Soweto Market", hours: { label: "Open until 18:00", tone: "success" }, ownerFirstName: "Davy" },
  stats: { salesToday: 450, ordersToday: 2, newOrders: 1, views: 0, viewsChange: null, salesWeek: 2650, salesWeekChange: 18, salesMonth: 8500, salesMonthCount: 18, pendingOrders: 1, products: 12, averageOrder: 331 },
  week: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"].map((date, i) => ({ date, total: [200, 0, 350, 300, 900, 450, 450][i] })),
  trending: [
    { name: "Fashion", slug: "fashion", sold: 42, change: 18, mine: false },
    { name: "Food and groceries", slug: "food-and-groceries", sold: 27, change: 42, mine: false },
    { name: "Services", slug: "services", sold: 9, change: -5, mine: true },
  ],
  today: { online: { count: 1, total: 250 }, walkIn: { count: 1, total: 200 } },
  needs: [
    { kind: "orders", title: "Dee Classic ordered", text: "1× Photo shoot · K250. Reply within 42 min.", at: new Date().toISOString(), href: "#", urgent: true },
    { kind: "messages", title: "2 unread messages", text: "Mwila: “Do you have size 40?”", at: new Date().toISOString(), href: "#", urgent: true },
  ],
  setup: {
    done: 3,
    total: 6,
    next: null,
    steps: [
      { key: "profile", label: "Shop name, logo and cover", done: true, href: "#" },
      { key: "location", label: "Location and map pin", done: true, href: "#" },
      { key: "hours", label: "Opening hours", done: false, href: "#" },
      { key: "products", label: "Add 3 products", done: true, href: "#" },
      { key: "verify", label: "Verify your shop", done: false, href: "#" },
      { key: "promotion", label: "Make your first promotion", done: false, href: "#" },
    ],
  },
  featured: { activeUntil: null, nextAt: null },
};

const ownPost = {
  ...posts[0],
  id: "own",
  author: { ...posts[0].author, name: "Bed Rose", you: true },
  product: posts[0].product ? { ...posts[0].product, stock: 0, isService: false } : null,
  reach: { seenBy: 126, orders: 1 },
};

const statuses: DesignOrderStatus[] = ["awaiting", "confirmed", "ready", "on_the_way", "collected", "delivered", "cancelled"];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-title-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Panel({ theme }: { theme: "light" | "dark" }) {
  const [segment, setSegment] = useState<"all" | "open" | "done">("all");
  const [tab, setTab] = useState<"posts" | "products">("posts");
  const [qty, setQty] = useState(2);
  const [method, setMethod] = useState<"pickup" | "delivery">("pickup");
  const [chip, setChip] = useState("all");
  const [saved, setSaved] = useState(false);
  const [likedPosts, setLikedPosts] = useState<string[]>([]);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [on, setOn] = useState(true);
  const [picking, setPicking] = useState(false);
  const [point, setPoint] = useState<[number, number] | undefined>();

  return (
    <div data-theme={theme} className="flex min-w-0 flex-1 flex-col gap-8 bg-bg p-5 text-ink">
      <h1 className="m-0 text-title font-semibold">{theme === "light" ? "Light" : "Dark"}</h1>

      <Section title="Cover">
        <Cover
          title="Your market, in your pocket"
          text="Find shops at Soweto, Comesa and more. Order now, pick up at the stall."
          actions={
            <>
              <Button variant="primary">Start shopping</Button>
              <Button variant="secondary" className="pk-btn-on-cover">Open your shop</Button>
            </>
          }
          note="Free for buyers. No card needed."
        />
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary">Place order</Button>
          <Button variant="secondary">Message shop</Button>
          <Button variant="brand">Follow</Button>
          <Button variant="ghost">Skip</Button>
          <Button variant="danger">Cancel order</Button>
          <Button variant="danger-quiet">Remove</Button>
          <Button loading>Saving</Button>
          <Button size="sm" icon={Icons.add}>Add</Button>
          <Button size="lg" icon={Icons.directions}>Directions</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton icon={Icons.back} label="Back" />
          <IconButton icon={Icons.cart} label="Cart, 3 items" count={3} />
          <IconButton icon={Icons.notifications} label="Notifications" dot />
          <IconButton icon={Icons.saveProduct} label="Save" pressed={saved} onClick={() => setSaved(!saved)} variant="filled" />
          <IconButton icon={Icons.add} label="Add to cart" variant="primary" />
          <IconButton icon={Icons.add} label="New post" variant="float" />
        </div>
      </Section>

      <Section title="Fields">
        <SearchField placeholder="Search products, shops, markets" />
        <TextField label="Product name" placeholder="Chitenge fabric" help="What buyers will search for." />
        <TextField label="Price" prefix="K" inputMode="decimal" error="Enter a price above K0." defaultValue="0" />
        <TextArea label="Description" optional maxLength={300} defaultValue="Cotton, wax print, 6 yards." />
        <PhoneField label="Phone number" defaultValue="977123456" />
      </Section>

      <Section title="Choices">
        <Checkbox label="Remember this phone" defaultChecked />
        <Radio name={`r-${theme}`} label="Cash at pickup" defaultChecked />
        <Radio name={`r-${theme}`} label="Mobile money" />
        <Switch label="New-order alerts" description="A text when someone orders." checked={on} onChange={(e) => setOn(e.target.checked)} />
        <QuantityStepper value={qty} onChange={setQty} max={5} />
        <OptionCard title="Pick up at the stall" description="Free. Ready in about an hour." checked={method === "pickup"} onSelect={() => setMethod("pickup")} />
        <OptionCard title="Delivery" description="K30 inside Lusaka." checked={method === "delivery"} onSelect={() => setMethod("delivery")} />
        <div className="flex flex-wrap gap-2">
          <LogoSlot name="MTN MoMo" />
          <LogoSlot name="Airtel Money" />
          <LogoSlot name="Zamtel Kwacha" comingSoon />
        </div>
      </Section>

      <Section title="Chips, tabs and segments">
        <ChipRow label="Categories">
          {["all", "fabric", "food", "electronics"].map((c) => (
            <Chip key={c} selected={chip === c} onClick={() => setChip(c)}>
              {c === "all" ? "All" : c[0].toUpperCase() + c.slice(1)}
            </Chip>
          ))}
          <Chip variant="outline">Price</Chip>
          <Chip onRemove={() => showToast("Filter removed")}>Soweto Market</Chip>
        </ChipRow>
        <Tabs label="Profile" value={tab} onChange={setTab} options={[{ value: "posts", label: "Posts" }, { value: "products", label: "Products", count: 24 }]} />
        <SegmentedControl label="Orders" value={segment} onChange={setSegment} options={[{ value: "all", label: "All" }, { value: "open", label: "Open" }, { value: "done", label: "Done" }]} />
      </Section>

      <Section title="Status and identity">
        <div className="flex flex-wrap gap-2">
          {statuses.map((s) => <OrderStatusPill key={s} status={s} />)}
          <StatusPill tone="promo">Promo</StatusPill>
          <StatusPill tone="sale">−20%</StatusPill>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <StockLabel stock={0} />
          <StockLabel stock={3} />
          <StockLabel stock={12} />
          <Price amount={249.5} was={320} />
          <Rating score={4.6} count={23} />
          <Rating score={null} count={0} />
        </div>
        <div className="flex items-center gap-3">
          <Avatar name="Mwila Fabrics" kind="shop" />
          <Avatar name="Chanda Mulenga" soft />
          <Avatar name="Chanda Mulenga" size="sm" />
          <span className="flex items-center gap-1 font-semibold">Bright Electricals <VerifiedTick /></span>
        </div>
      </Section>

      <Section title="Feedback">
        <Banner tone="warning" title="Mwila Fabrics hasn't replied yet">We will remind them. You can cancel for free until they confirm.</Banner>
        <Banner tone="success" title="Order collected" onDismiss={() => undefined} />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => showToast("Saved")}>Toast</Button>
          <Button variant="secondary" onClick={() => showToast("Removed from cart", { action: { label: "Undo", onClick: () => undefined } })}>Toast with Undo</Button>
          <Button variant="secondary" onClick={() => setSheet(true)}>Sheet</Button>
          <Button variant="secondary" onClick={() => setDialog(true)}>Dialog</Button>
          <Menu
            trigger={<IconButton icon={Icons.more} label="More" />}
            items={[
              { label: "Share", icon: Icons.share, onSelect: () => undefined },
              { label: "Report", icon: Icons.report, onSelect: () => undefined, danger: true },
            ]}
          />
        </div>
        <EmptyState icon={Icons.ordersCustomer} title="No orders yet" action={<Button variant="primary">Start shopping</Button>}>
          When you order from a shop, you can follow it here.
        </EmptyState>
        <ProductGrid>
          <ProductCardSkeleton />
          <ProductCardSkeleton />
        </ProductGrid>
        <FeedPostSkeleton />
        <ListRowSkeleton />
      </Section>

      <Section title="Products, shops and markets">
        <ProductGrid>
          {products.map((p, i) => (
            <ProductCard key={p.id} product={p} saved={i === 0} onSave={() => undefined} onAdd={() => undefined} style={{ ["--i" as string]: i }} />
          ))}
          {/* Photo details on cards: the product near the top kept in view, and a cut-out on its light tile. */}
          <ProductCard product={{ ...products[0], id: "p-focus", name: "Tall photo, focus set", photo: topProduct.url, photoInfo: { ...topProduct, focus: [0.5, 0.135] } }} onAdd={() => undefined} />
          <ProductCard product={{ ...products[0], id: "p-clear", name: "Cut-out photo", photo: cutOut.url, photoInfo: cutOut }} onAdd={() => undefined} />
        </ProductGrid>
        <ProductCard product={products[1]} layout="row" onAdd={() => undefined} />
        <ShopCard shop={{ name: "Mwila Fabrics", verified: true, marketName: "Soweto Market", rating: 4.6, reviewCount: 23, productCount: 48, href: "#" }} onFollow={() => undefined} />
        <ShopCard shop={{ name: "New Stall", productCount: 0, href: "#" }} following />
        <MarketCard market={{ name: "Soweto Market", shopCount: 120, productCount: 2300, status: { label: "Open now", tone: "success" }, href: "#" }} />
        <MarketCard market={{ name: "Kabwata Market", shopCount: 0, productCount: 0, href: "#" }} action={<Button variant="ghost" size="sm">Sell here</Button>} />
      </Section>

      <Section title="Cart">
        <CartShopHeader shopName="Mwila Fabrics" marketName="Soweto Market" />
        <CartLine line={{ id: "c1", name: "Chitenge fabric, 6 yards", price: 180, quantity: qty, stock: 5 }} onQuantity={setQty} onRemove={() => showToast("Removed", { action: { label: "Undo", onClick: () => undefined } })} />
        <CartLine line={{ id: "c2", name: "Rechargeable lamp", price: 249.5, quantity: 1, stock: 1 }} onQuantity={() => undefined} onRemove={() => undefined} issue="Only 1 left. We changed your quantity." />
      </Section>

      <Section title="Feed">
        <Composer name="Chanda Mulenga" prompt="What are you looking for?" onOpen={() => undefined} />
        {posts.map((p) => (
          <FeedPost key={p.id} post={p} liked={likedPosts.includes(p.id)} onLike={() => setLikedPosts((ids) => (ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id]))} onSave={() => undefined} />
        ))}
      </Section>

      <Section title="Photo focus picker">
        <Button onClick={() => setPicking(true)}>Choose where the product is</Button>
        <FocusPicker src={picking ? topProduct.url : null} point={point} onClose={() => setPicking(false)} onPick={(p) => { setPoint(p ?? undefined); setPicking(false); }} />
      </Section>

      <Section title="Seller home">
        <div className="seller-home grid gap-4 bp-md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <SalesCard data={shopHome} />
            <NeedsCard needs={shopHome.needs} />
            <StatTiles data={shopHome} className="!px-0" />
            <SetupCard setup={shopHome.setup} onStep={() => false} />
            <ShopPostBox name="Bed Rose" logo={null} market="Soweto Market" onOpen={() => undefined} />
          </div>
          <div className="flex flex-col gap-1.5">
            <TrendingCard rows={shopHome.trending} market="Soweto" />
            <FeedPost post={ownPost} productAction={<Button>Restock</Button>} />
          </div>
        </div>
      </Section>

      <Section title="Photo shapes">
        <FeedList className="photo-shapes -mx-5 bp-md:mx-0">
          {photoPosts.map((p) => (
            <FeedPost key={p.id} post={p} onAdd={() => undefined} onPhoto={() => undefined} />
          ))}
        </FeedList>
      </Section>

      <Section title="Orders">
        <OrderTracker steps={PICKUP_STEPS} current={2} />
        <OrderTimeline
          steps={DELIVERY_STEPS.map((s, i) => ({ ...s, detail: i === 0 ? "You placed the order" : undefined, time: i === 0 ? "09:14" : undefined }))}
          current={1}
        />
        <OrderCard
          order={{
            id: "cm4x7d18026",
            createdAt: new Date(now - 3 * hour),
            status: "ready",
            method: "pickup",
            shopName: "Mwila Fabrics",
            marketName: "Soweto Market",
            payment: "Pay cash at pickup",
            paymentIcon: Icons.cash,
            items: [
              { name: "Chitenge fabric", quantity: 2, price: 180 },
              { name: "Head wrap", quantity: 1, price: 60 },
              { name: "Needle set", quantity: 1, price: 15 },
            ],
          }}
          steps={PICKUP_STEPS}
          current={2}
          action={<Button variant="primary" size="sm" icon={Icons.directions}>Directions</Button>}
        />
      </Section>

      <Section title="Messages and lists">
        <ChatThread className="rounded-[var(--radius-lg)] border border-line">
          <ChatContextCard title="Chitenge fabric, 6 yards" subtitle="K180 · Mwila Fabrics" href="#" />
          <ChatDay>Today</ChatDay>
          <ChatBubble mine={false} sentAt={new Date(now - hour)}>Muli bwanji! Yes, we have the blue one.</ChatBubble>
          <ChatBubble mine sentAt={new Date(now - 50 * 60 * 1000)} read>Great, I will order two.</ChatBubble>
          <ChatSystemLine>You placed order #D18026</ChatSystemLine>
        </ChatThread>
        <List label="Messages">
          <ListHeading>Today</ListHeading>
          <ListRow avatar={{ name: "Mwila Fabrics", isShop: true }} title="Mwila Fabrics" subtitle="Yes, we have the blue one." end="14:02" unread href="#" />
          <ListRow icon={Icons.ordersCustomer} iconClassName="bg-success-soft text-success" title="Order ready for pickup" subtitle="#D18026 at Soweto Market" end="2h" />
          <ListRow icon={Icons.settings} title="Settings" href="#" />
        </List>
        <Table
          caption="Products"
          rowKey={(r) => r.id}
          rows={products}
          columns={[
            { key: "name", header: "Product", cell: (r) => r.name },
            { key: "stock", header: "Stock", cell: (r) => (r.isService ? "Service" : r.stock), numeric: true },
            { key: "price", header: "Price", cell: (r) => formatMoney(r.price), numeric: true },
          ]}
        />
      </Section>

      <Section title="Navigation">
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line">
          <TopBar title="Order #D18026" />
        </div>
        <div className="flex flex-wrap gap-4">
          <div className="h-[420px] overflow-hidden rounded-[var(--radius-lg)] border border-line [&_.pk-sidebar]:!flex">
            <Sidebar
              homeHref="/customer"
              groups={[{ items: navItems("customer").map((n) => (n.key === "messages" ? { ...n, count: 3 } : n)) }]}
              user={{ name: "Chanda Mulenga", subtitle: "Customer" }}
            />
          </div>
          <RailSection title="Popular shops" action={<Button variant="ghost" size="sm">See all</Button>}>
            <ListRow avatar={{ name: "Mwila Fabrics", isShop: true }} title="Mwila Fabrics" subtitle="Soweto Market" />
          </RailSection>
        </div>
      </Section>

      <SheetOrDialog
        open={sheet}
        onOpenChange={setSheet}
        title="Filters"
        footer={<Button variant="primary" block onClick={() => setSheet(false)}>Show 24 products</Button>}
      >
        <Checkbox label="In stock only" />
      </SheetOrDialog>
      <Dialog
        open={dialog}
        onOpenChange={setDialog}
        title="Cancel this order?"
        description="Mwila Fabrics will be told, and the items go back on sale."
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(false)}>Keep order</Button>
            <Button variant="danger" onClick={() => setDialog(false)}>Cancel order</Button>
          </>
        }
      />
    </div>
  );
}

export function ComponentGallery() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center justify-between gap-4 border-b border-line bg-surface px-5 py-3">
        <p className="m-0 text-sm text-ink-muted">Design-system components. Not shown in production.</p>
        <ThemeToggle />
      </header>
      <div className="flex flex-col xl:flex-row">
        <Panel theme="light" />
        <Panel theme="dark" />
      </div>
      <BottomNav items={navItems("customer")} />
    </div>
  );
}
