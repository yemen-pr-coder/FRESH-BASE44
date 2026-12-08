# FRESH — Premium Grocery Shopping (Web Demo)

FRESH is a premium **Arabic-first** grocery shopping experience for fresh fruits,
vegetables, and leafy greens, targeting the Saudi Arabian market. Currency is the
Saudi Riyal (SAR), layout is right-to-left, and the design uses the FRESH brand
palette (dark green `#086A3A`, action green `#16A34A`, background `#F7FAF7`, orange
accent `#E6A23C`) with the Cairo font.

> ⚠️ **Platform limitation — please read.**
> The original Phase 1 request specified a **native Android (Kotlin / Jetpack
> Compose)** application. This build environment (Base44) produces **web
> applications** and cannot generate, compile, or run a native Android project —
> there is no Android SDK, Gradle, Kotlin compiler, or emulator here.
>
> With the user's explicit approval, this deliverable is a **web application
> implementation** of the same FRESH product: the same screens, design system,
> demo catalog, local cart, and demo checkout flow. It is clearly labeled as a
> web version, not native Android. The native Kotlin/Compose project remains a
> future task to be built in Android Studio outside this platform.

---

## Implemented features (Phase 1)

**Screens**
- Home (search bar, promo banner, categories, featured / seasonal / popular products, add-to-cart)
- Category listing (per category) + all-categories overview
- Product details (image, description, unit, quantity stepper, add to cart, related products, favorite)
- Shopping cart (add / remove / change quantity, subtotal, delivery fee, total, empty state)
- Checkout flow: delivery address → order review → payment method → order confirmation
- Order history + order details with status timeline
- Favorites
- Customer profile + saved addresses
- Notifications & customer support
- Welcome / onboarding, demo sign-in, demo registration
- Splash branding via the FRESH header and welcome screen

**Core behavior**
- Local cart with `localStorage` persistence across navigation
- Decimal-safe money: all amounts stored as integer **halalas** (1 SAR = 100 halalas)
- Estimated delivery fee with free-delivery threshold
- Empty, loading, and error-ready states
- Arabic RTL layout throughout, consistent bottom navigation, Android/browser back navigation
- Reusable composable components and a token-based design system
- Product imagery: verified Unsplash stock photos plus AI-generated studio
  photos hosted on the platform media CDN (`media.base44.com`), all permanent
  URLs. The shared `<Image>` component retries the original before falling
  back; `ProductImage` adds a category-keyed emoji tile as a final fallback.

**Backend integration readiness**
- `src/lib/api/` contains API config, a token-store boundary, an HTTP client
  (auth injection, timeout, network-error handling), and repository interfaces
  (Product, Auth, Cart, Order, Address) currently backed by demo data. Swap the
  bodies for `httpClient` calls when the Django REST Framework backend is live.

**Tests**
- 38 unit tests across 3 files (Vitest): SAR price formatting & quantity
  utilities, cart calculations & checkout validation, and the demo-mode API
  client contract (rejects calls while `demoMode` is on). Run with `npm test`.

## Demo vs. production — what is NOT real

- All **products, prices, addresses, and orders are demonstration data.**
- Cart totals are **local estimates**, not authoritative prices. A future server
  must validate prices, stock, discounts, delivery fees, and the final total.
- The checkout **does not contact a server or process any payment.** The
  confirmation screen explicitly states this is a demo confirmation only.
- Demo authentication **does not verify credentials** and stores no real tokens.

## Tech stack

React 19 · TanStack Router / TanStack Start · Tailwind CSS · Vite · Vitest

## Setup & build

```bash
npm install        # install dependencies
npm run dev        # start the dev server
npm run build      # production build
npm test           # run unit tests (Vitest)
```

## Project structure

```
src/
  components/fresh/        # Reusable UI components (ProductCard, BottomNav, etc.)
  components/ui/           # shadcn/ui primitives
  lib/
    money.js               # Decimal-safe SAR money utilities
    cartUtils.js           # Pure cart calculation + validation logic
    cartContext.jsx        # Cart state (localStorage-backed)
    favoritesContext.jsx   # Favorites state
    ordersContext.jsx      # Demo order history state
    checkoutContext.jsx    # Checkout step state (address, payment)
    demoAuthContext.jsx    # Demo auth (local only)
    demoData.js            # DEMO products, categories, addresses, orders
    api/
      config.js            # API base URL + endpoints (Django-ready)
      tokenStore.js        # Secure token storage boundary
      httpClient.js        # Fetch wrapper with auth + error handling
      repositories.js      # Repository interfaces (demo-backed)
    __tests__/             # Vitest unit tests
  routes/
    _fresh.jsx             # Main app layout (header + bottom nav)
    _fresh/                # Shopping screens (home, product, cart, checkout, …)
    welcome.jsx, login.jsx, register.jsx   # Full-screen auth/onboarding
```

## Remaining tasks before production

1. Build the **Django REST Framework + PostgreSQL** backend (next engineering phase).
2. Implement real **token-based authentication** and replace the demo auth context.
3. Wire the repository interfaces to `httpClient` with real endpoints; flip
   `API_CONFIG.demoMode` to `false`.
4. Add **server-side validation** of prices, stock, discounts, delivery fees, and totals.
5. Integrate a **real payment gateway** (e.g., mada / Apple Pay / STC Pay).
6. Move demo product images to a backend-managed media service once the Django
   backend is live (currently on the platform media CDN — permanent URLs).
7. Add end-to-end and RTL tests on real devices.
8. Build the **native Android (Kotlin / Jetpack Compose)** application separately
   in Android Studio — this web app is not that project.