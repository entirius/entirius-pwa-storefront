# Testing

Two layers:

- **Unit — Vitest** (`vitest.config.mts`): `pnpm test`. Pure logic (normalizers, query helpers, link resolution), `*.test.ts` next to the file it tests, no network. Runs in CI as the `test` job. CI tests on a copy of `_CONFIG.example`, a developer on their shop's `_CONFIG`: a test whose fixtures depend on a mapping the shop sets mocks that part with the example's, as `lib/seo/build.test.ts` does with `SEO`.
- **E2E — Playwright** (`playwright.config.ts`, specs in `tests/e2e/`): `pnpm test:e2e`. Needs the live backend, so it runs locally, not in CI yet.

```bash
pnpm test:e2e              # headless; reuses a running `pnpm dev`, starts one otherwise
pnpm test:e2e --headed     # watch the browser
pnpm test:e2e --ui         # Playwright UI mode
```

- Uses the locally installed Google Chrome (`channel: "chrome"`) — no `playwright install` needed.
- `baseURL` is `SITE_URL` from `_CONFIG/app.config.json`.
- Tests hit a **live backend** with seeded data: Słoik Chwil ("Jar of Moments"), the demo shop of `entirius-test-package-1` that [entirius-zeno](https://github.com/entirius/entirius-zeno) seeds (`make setup`). There are no API mocks; a missing or wrong backend fails every spec.
- The storefront under test is built the way zeno builds it (`docker/Dockerfile.pwa` of zeno): `_CONFIG` holds the channel `sloik-pl` with its checkout, newsletter, agreements and stock-alerts keys, the menu's eight root categories, and two country profiles on that one channel: `default` (no URL prefix; languages `pl` and `en`, Polish unless the `lg` cookie says otherwise; PLN only) and `pl` (addresses under `/pl/`, Polish). The specs read the English text, so `playwright.config.ts` starts every context with `lg=en`; a spec about the Polish side sets `lg=pl` itself. `API_BASE_URL` is zeno's service (`http://localhost:8100`), `SITE_URL` the address the storefront is served on.
- **Dataset values live in one file, `tests/e2e/support/dataset.ts`**: the channel, profiles, language and currency, the SKUs and url keys of the products the specs use (and what each is there for: in stock, sold out, reduced, unpriced, configurable), the categories, the menu, the search phrases, the filters, the checkout and pick-up methods, the discount code and the mail subjects. A dataset change is a change of that file, not of the specs. The package's own role names (`cart_probe_sku`, `oos_sku`, ...) are in `package/demo/dataset.toml` of `entirius-test-package-1`.
- What this dataset cannot show is skipped with `test.skip(...)` and the reason: the channel has one currency and one delivery country (no currency switch, no second country's address formats), a menu of eight roots (no one-row header), no blog under `/blog` (the posts of the package are on the hidden channel `sloik-bdd`), no accordion tile and no icon-grid section in its CMS pages, and a gift rule whose carts report no gift (`GRATIS` in the dataset file).
- Enter pages through the proxy (`page.goto("/catalog/...")`), never by setting country cookies by hand — the proxy is part of what is tested.
- `signup.spec.ts` reads the confirmation mail from GreenMail, the local backend's mail sandbox (zeno `make mail`, REST `http://localhost:8380`; another URL via `GREENMAIL_API_URL`). So does `support/account.ts` when it signs up a test customer: since accounts 6.0.1 the signup response carries no confirmation key, the link in the mail is the only way to activate. The backend must build the link with `NEW_ACCOUNT_REDIRECT_URL` pointing at this storefront's `/user-handler` (zeno sets `http://localhost:3100/user-handler`; only the path and the key of the link are used). `password.spec.ts` reads the reset mail the same way; the backend builds its link with `RESET_PASSWORD_REDIRECT_URL`, which must point at `/reset-password` (`http://localhost:3100/reset-password` locally) — unset, every reset request answers 500.
- Test customers (`support/account.ts`). accounts >= 6.0.2 limits signup to 10 an hour, login to 30 a minute and the password reset mail to 3 an hour per e-mail, per address, and every call of the suite comes from one address (the docker gateway). So a spec with a signed-in customer does not sign one up on every run:
  - `test_account(request, name)`: the spec's own `e2e-<name>@example.com`, signed up only while it does not exist (a fresh database, a reseed); the seeded demo customer (`demo@example.com`) is left alone; `fresh_account(request, what)`: a new one, only where a fixed one cannot serve (the password reset, limited per e-mail).
  - Each spec starts by resetting its customer (open carts closed, and on request the address book, the wishlist, the profile names), not by cleaning up at its end, so a run stopped half-way does not break the next one. Two specs never share a customer: the two workers run specs side by side. `password.spec.ts` puts the password back after changing it, and the next run does it when one stopped in between.
  - A full run signs up three customers (`signup.spec.ts`, `newsletter.spec.ts`, the reset); zeno raises the limit to 200 an hour per address on its stack. API sign-ins are kept per worker for 4 minutes to stay under the login limit.
  - A fixed customer's GreenMail mailbox keeps the mails of earlier runs: count them first (`mail_count`) and wait for the next (`mail(..., earlier)`).
- `wishlist-account.spec.ts` needs the accounts product list (SKUs per channel, which the account wishlist accepts) filled from PIM. The test package seed runs `fill-accounts-product-representation-from-pim`; on a stack seeded before that, run it once in the service container (`python manage.py fill-accounts-product-representation-from-pim`) — empty, every wishlist add answers 400 "No SKUs in accounts product representation".
- A gap of the dataset is skipped with `test.skip(...)` and the reason, not deleted; a spec that fails on a product defect stays a plain failing test.
- django-agreements >= 3.0.1 lets one email address subscribe to the newsletter three times an hour (429 after that). A spec that subscribes for real uses a fresh address (`newsletter.spec.ts`); one that only checks the storefront sends the subscription answers the call itself (`checkout-guest.spec.ts`).
- Three specs place a real order for the simple product every run (`checkout-guest.spec.ts`, the order in `account.spec.ts`, the pick-up order in `delivery-points.spec.ts`), and every order reserves stock for good. The product (`PRODUCTS.simple`, A calm breath) has 40 pieces, so after about 13 full runs it is out of stock and every spec that adds it to the cart fails with "Out of stock" — reseed the backend (the specs' own customers are signed up again on the next run).
- Failure screenshots and traces land in `test-results/` (gitignored); open a trace with `pnpm exec playwright show-trace <path>`.
- `visual.spec.ts` compares home, catalog, PDP and cart with baselines in `tests/e2e/visual.spec.ts-snapshots/` (macOS only, product photos masked). The baselines were taken on the Emporium dataset this suite used to run on: record them again on a Mac against the demo shop (`pnpm test:e2e visual --update-snapshots=all`) before trusting the spec there. After an intended visual change: `pnpm test:e2e visual --update-snapshots=all`, then review the new PNGs in the diff. `contrast.spec.ts` checks WCAG AA of the semantic color pairs.

## The storefront under test

`_CONFIG` for the demo shop, as zeno's `docker/Dockerfile.pwa` writes it on top of `cp -r _CONFIG.example _CONFIG` (`API_BASE_URL` is zeno's service; `SITE_URL` the address you serve the storefront on):

```bash
node -e "
const fs = require('fs');
const rw = (f, fn) => { const p = '_CONFIG/' + f; fs.writeFileSync(p, JSON.stringify(fn(JSON.parse(fs.readFileSync(p))), null, 2)); };
rw('app.config.json', c => ({ ...c, API_BASE_URL: 'http://localhost:8100', SITE_URL: 'http://localhost:3100',
  MENU_CINFGURATION: { ...c.MENU_CINFGURATION, CONFIG_QUERY: { url_key: ['nastroje','okazje','pory-roku','kolekcje','zestawy','na-zamowienie','akcesoria','chwile-z-odzysku'] } } }));
rw('channels.config.json', () => ({ 'sloik-pl': { CHANNEL_LABEL: 'sloik-pl', API_CHECKOUT_KEY: 'sloik-checkout-sloik-pl-dev-key',
  API_NEWSLETTER_KEY: 'zeno-dev-only-newsletter-subscribe-key', API_AGREEMENTS_KEY: 'zeno-dev-only-newsletter-subscribe-key',
  API_STOCK_ALERTS_KEY: 'zeno-dev-only-stock-alerts-subscribe-key' } }));
rw('countries.config.json', () => ({
  default: { languages: ['pl','en'], default_language: 'pl', currencies: ['pln'], default_currency: 'pln', channels: ['sloik-pl'], default_channel: 'sloik-pl' },
  pl: { languages: ['pl'], default_language: 'pl', currencies: ['pln'], default_currency: 'pln', channels: ['sloik-pl'], default_channel: 'sloik-pl' } }));
"
pnpm build && pnpm start          # not `-H 127.0.0.1`: the proxy then redirects `/` to itself
```

## Theme override

`tests/theme-example/` is a theme with one file, its own `src/components/product-card.tsx`. `pnpm test:e2e:theme`
links it at `theme/`, clears the dev cache, runs `tests/e2e/theme-override.spec.ts` against a dev server of its own and
removes the link again: the listing and similar products show the theme's card, the rest of the product page stays the
default theme's. A server already on :3100 stops it; the default run skips the spec.

## JS budget

The `build` job fails when the JS a page loads first (gzip) goes over the limits, shared (root layout) or per route. Locally: `pnpm build`, then `node .github/scripts/js-budget.mjs`. The limits are constants at the top of the script.
