# Feature map example

`.agents/skills/verify/features/README.md` is the index:

```markdown
# Feature map

One file per user-facing feature. The map is the verification source of truth;
a proof that drives one convenient entry point is incomplete when others exist.

| Feature | File | Happy path | Known gaps |
|---|---|---|---|
| Order list | `orders.md` | filter → open order | export not seeded |
| Checkout | `checkout.md` | add item → pay (test mode) | 3DS mocked |
```

One feature file:

```markdown
# Checkout

## Sub-features

- add item to cart
- apply coupon
- pay in test mode
- receipt page

## How to get to it (user POV)

Sign in as `buyer@example.test` / `seed password`, open `/products`, add any item,
then `/cart` → **Checkout**.

## Driving it with Playwright

1. `page.goto('/products')`, click the first `[data-testid="add-to-cart"]`.
2. `page.goto('/cart')`, expect `getByRole('heading', { name: 'Cart' })`.
3. Fill coupon `SAVE10`, click **Apply**, expect the total to drop by 10%.
4. Click **Pay**, wait for `/receipt`, expect an order id matching `ORD-\d+`.

## Gotchas

- Seed data has no shippable address; create one via `/account/addresses` first,
  otherwise checkout fails with "address required".
- Test-mode payment rejects cards not prefixed `4242`; the failure is intentional.
- The receipt row is written asynchronously; poll the receipt endpoint up to 5s.
```

## Rules

- Four H2s exactly: `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, `Gotchas`.
- Names come from what the user sees, not internal module names.
- A missing precondition is a documented failure, never a weakened journey.
- Update the file in the same change that alters the feature; `--maintain` re-syncs the map.
