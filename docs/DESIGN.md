# LittleCupboard requirements and design

LittleCupboard is a mobile-first app for a family to share a shopping list, store recipes, and plan lunch for every day of the current and next week. The main shopping experience must be fast enough to use one-handed in the store. More detailed setup belongs in settings.

This document records the requirements and the design decisions behind them. It describes intent, not progress: git history records what changed.

## Decisions and context

- Name: **LittleCupboard**, chosen by the user on 2026-10-02. Previously ForkBasket (the NAS volume and database file keep that name).
- Household: the whole household shares one list. Collaboration must work on separate devices simultaneously.
- Frontend preference: TanStack Start, TypeScript, Tailwind CSS, and Radix or similar accessible components.
- Backend preference: Rust, Tokio, Axum, and ts-rs for shared API types.
- Environment: NixOS; use the project’s locked Nix flake, verify tools inside it, and use committed npm and Cargo lockfiles.
- Sign-in (2026-10-23): optional Pocket ID passkey sign-in (OIDC) leads the sign-in screen when configured; email/password stays as a fallback for anyone without a passkey. See [DEPLOYMENT.md](DEPLOYMENT.md#passkey-sign-in-oidc-optional).
- Current design direction: warm ivory, forest green, gentle pastel food tiles, expressive food illustrations, recipe photography, friendly serif headings, and restrained animations.

## Shopping list requirements

The main screen uses large, easy-to-press tiles inspired by Bring. Pressing an item checks it and moves it to a recently checked section below the active list. Pressing a recently checked item brings it back. Holding an active or checked entry opens its edit dialog. Right-click and Shift+F10 provide desktop and keyboard equivalents. Cancel a pending hold when the user scrolls or moves away. Keep ordinary shopping one tap and remove separate pencil buttons from tiles.

The user accepted the initial visual direction but requested less clutter, especially on the shopping page. Prioritize the shop picker, item addition, and recently checked entries. Shopping now defaults to a continuous tile grid, sorted by store category/aisle order. Category headings and separate grids are optional through Settings → Shopping list → Group by category, with an account-specific device preference. Hide secondary restock suggestions in an expandable section. Avoid promotional copy, sidebar cards, and repeated visual confirmations during ordinary checking.

Adding an item should provide autocomplete from a substantial built-in catalog. Support creating custom items and assigning them to groups. A custom item can be a one-off (2026-10-24), such as a particular blanket: it stays out of the catalog, autocomplete, cupboard and purchase learning, and is deleted with its list entry when the trip finishes or it is removed; undo brings it back. Built-in items cannot be one-offs. Catalog items may carry a description (2026-10-24) that fills in the note when the item goes on the list without one. A new item created from the shopping dialog keeps its note as the description; editing a list note changes the description only when “Use this note next time too” is ticked. The learned “usual note” was removed at the user's request: notes rarely repeat exactly, and a variant bought often (such as lactose-free Valio milk) works better as its own item. When the assistant is enabled, a newly typed item gets a quiet AI suggestion (2026-12-07): the existing item it means, or a plain English catalog-style name, offered with a Use button rather than applied, while the group and shelf life fill in silently. Saving a new item without a picture queues its icon in the background whatever the automatic-icons setting, instead of drawing it inside the dialog. Each item may have a photo or illustration, a quantity, and additional free text for an exact brand, color, size, variant, or instruction.

Adding ingredients from a recipe or weekly plan must avoid duplicate tiles and preserve required quantities. Sum compatible units; do not silently add unlike units. Preserve descriptions and reactivate checked items when they are needed again. Production handling should distinguish compatible products from materially different variants when a household wants separate items.

Required group coverage includes fruits, vegetables, milk, cheese, meat, fish, ingredients, spices, grain products, snacks, sweets, beverages, household, care, health, pet supplies, home, garden, bread, pastries, frozen, and convenience foods. The first mockup combines some adjacent groups for readability. Production catalog and store settings should support the full set, custom groups, and fine-grained ordering.

Settings should maintain favorite stores and a separate group order for each. The main screen must include a searchable autocomplete for the current store because the configured list may be long. Search names and locations, support touch and keyboard selection, and preserve the chosen shop if the search is canceled. Switching stores immediately sorts the list to match that store’s aisles. Ingredient images and item images are optional attachments in the eventual data model.

## Recipes and weekly lunches

Start browsing with photo tiles for breakfast, lunch, dinner, snacks and desserts where available. Tags assign occasions. Quick mains also fit lunch. Combine these with search and other filters.

Store family recipes with a name, ingredients and amounts, instructions, servings, preparation time, optional tags, favorites, and an optional attached image. Support uploaded images and, when configured, AI-generated images through the appropriate provider capability.

Plan lunch for each day of the current and next week. A family member can select or replace a recipe or leave a day open. Day picks, serving and option changes, and suggestions sync as shared drafts. Review changes in shopping quantities before approving or discarding a week. Only approved meals contribute automatic “Meal plan” items. Later edits leave approved groceries in place until the next approval. A double batch can supply the next day without ordering the same ingredients twice. Explicitly adding one recipe’s ingredients remains available from recipe detail. Scale quantities with servings. Allow users to omit ingredients they already have.

The prototype derives requirements for today through the end of next week. Sum each product’s compatible amounts across planned meals, then treat manually listed quantities as coverage rather than adding the same requirement twice. Keep unlike units as distinct amounts on one tile. Checking credits the specific current meal requirements so groceries do not repeatedly return after reloads or unrelated edits; restoring undoes the last check’s credits. A later meal or increased requirement can add more. Removing a planned ingredient skips the current requirements while allowing future additions. Changing/removing a meal removes obsolete automatic entries while preserving manually added groceries and notes. Note-only edits continue following the plan; explicitly changing a quantity overrides current requirements and adopts the chosen amount as a manual grocery, including when the amount is smaller. These credits are best-effort meal coverage, not exact pantry inventory. Production should reconcile them with confirmed pantry observations and durable purchase events.

Suggest a weekly schedule from saved recipes. Initial deterministic suggestions can favor overlapping ingredients, reasonable preparation times, varied meals, and favorite recipes. Production suggestions should also use household preferences, cooking history, likely inventory, and feedback. A recipe suggested by an AI assistant is a draft until the family chooses to save it.

## Learning household patterns

The user explicitly requested learning from meal and shopping patterns, optionally with AI, and suggesting new things to try. Make this part of the product architecture rather than an isolated chatbot feature.

Capture durable household events with timestamps, store, actor, item or recipe identity, and applicable quantity: item added, checked, restored or removed; shopping trip completed; recipe planned, replaced, favorited or marked cooked; suggestion accepted, edited, dismissed or snoozed. Do not treat a planned meal as a cooked meal. A checked grocery is a likely purchase, and the user must be able to correct it.

Use simple, inspectable signals first:

- Estimate restocking intervals from repeated purchases, using robust intervals and confidence rather than a fixed assertion that an item is empty.
- Learn preferred brands, package sizes, stores, common shopping days, and products bought together.
- Learn meal frequency, favorites, weekday preparation-time patterns, serving sizes, and recipes frequently replaced or skipped.
- Rotate familiar meals to avoid repetition, and reuse ingredients to reduce waste.
- Suggest a few new meals or products adjacent to accepted favorites, alongside familiar options. Let the household choose the degree of variety.
- Explain suggestions with actual evidence: “usually bought every 7 days,” “not cooked for 3 weeks,” or “uses spinach already on the list.” Allow dismissal, snoozing, correction, and history reset.

Inventory is best effort. Purchases add estimated availability; cooking can decrement known ingredients if the family confirms it. Consumption between meals, waste, and purchases outside the app remain uncertain. Show “likely available” and “worth checking,” never imply an exact stock count from guesses. A manually confirmed pantry amount overrides estimates.

An optional AI layer can turn these signals into household-friendly meal plans, identify common themes in favorite recipes, propose variations and new recipes, and help compile shopping additions. Provide relevant summaries instead of shipping complete household history by default. Keep deterministic replenishment and planning usable without AI.

## Optional AI assistant

Support OpenAI-compatible base URLs, API keys, model selection, and connection validation through settings. Configuration belongs on the backend; never ship provider secrets to the browser or store them in localStorage. Treat image generation as a separate optional provider capability since not every compatible chat endpoint supports it.

Hide the assistant in ordinary navigation until the household has a configured provider. Its capabilities should include natural-language shopping additions, restock help, recipe drafting, variants of existing recipes, and weekly planning. Return typed proposals for ingredient amounts, product matches, new recipes, and schedule changes. Let users review proposals before changing their lists or saving recipes. Enforce household access when calling tools and validating model output.

## Production architecture

Production uses a TanStack Start SPA shell served by Rust/Axum, with household snapshots, accounts, operations, history, private images and encrypted provider configuration persisted in SQLite. Migrations and transactional writes support the first self-hosted family deployment.

Core records: household, member, invitation, product, product alias and variant, group, store, store group order, shopping list and item, purchase event, pantry observation, recipe, recipe ingredient, image attachment, daily meal plan, cooked meal, suggestion, suggestion feedback, and server-side provider configuration.

Use authenticated household-scoped mutations and a server-authoritative event stream. SSE is a suitable starting point: ordinary HTTP mutations plus SSE notifications simplify reconnection and work well for shopping collaboration. Each operation needs an idempotency key and version information. Persist changes before broadcasting. Use optimistic UI, visible connection state, reconnect backoff, and recovery from a missed event cursor. Concurrent quantity changes and edits need explicit reconciliation; whole-state localStorage replacement is not a production sync design.

Keep provider calls, credentials, uploaded attachments, and event history on the backend. Generate TypeScript response/request types from Rust with ts-rs. Validate inputs on the server even when the frontend already validates them.
