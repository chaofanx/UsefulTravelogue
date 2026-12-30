# Useful Travelogue

English | [简体中文](README.zh.md)

![Useful Travelogue Banner](./docs/images/hero.jpg)

Useful Travelogue (好用旅记) is a WeChat Mini Program for group travel expense tracking and bill splitting, built with [TDesign MiniProgram](https://tdesign.tencent.com/miniprogram) and the Skyline rendering engine.

## Related Repositories

- **Mini Program (frontend):** https://github.com/chaofanx/UsefulTravelogue
- **Backend API server:** https://github.com/chaofanx/UsefulTravelogueServer

## Features

![Useful Travelogue Overview](./docs/images/overview.jpg)

![Useful Travelogue Mini Program Preview](./docs/images/miniapp.jpg)

- Collaborative travel books (create/manage books, invite and join members, member aliases)
- Travel expense management (income/expense, categories, multi-currency with CNY conversion, category statistics and ring charts)
- Travel schedules with dates constrained to the book's travel date range
- Bill splitting and settlement (smart and traditional modes, settlement records)
- Book-level authorization and Excel export (backend)
- Personal profile and feedback

## Optional TripMap integration

Deploy the backend version supporting TripMap integration. Create or choose a book whose start and end dates match the [TripMap](https://github.com/chaofanx/TripMap) trip. The book creator opens **Book settings → Link TripMap**, selects **Scan to link**, scans the linking QR code from the matching TripMap trip, confirms the trip name, date range and permission scope, then returns to the TripMap web page to finish linking and initiate the sync. If scanning is unavailable, generate a one-time code valid for 10 minutes and paste it into the web page instead.

- Phase one imports itinerary locations, addresses, coordinates, dates, periods, exact times and ordering from TripMap only. Notes, reservations, images and financial data (expenses, budgets, settlements, etc.) are not transferred.
- Repeated syncs update imported stops, without touching manually created schedules. Stops removed in TripMap are not deleted automatically, preserving existing bill associations.
- Return to the itinerary page to refresh. Imported schedules are marked TripMap; editing them locally may be overwritten on the next sync.
- Creators can revoke an unused code, cancel an approved but unfinished QR link, or unlink without deleting imported content or bills. Only scan trusted TripMap linking QR codes and never share linking credentials.

Local regression tests: `node --test tests/tripmap-integration.test.mjs` (mock WeChat runtime and API).

## Getting Started

1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/chaofanx/UsefulTravelogue.git
   cd UsefulTravelogue
   npm install
   ```

2. Configure the environment:
   ```bash
   cp utils/env.example.js utils/env.js
   ```
   Edit `utils/env.js` and set `BASE_URL` to your backend API address, including the `/api/v1` prefix.

3. Configure the WeChat project:
   ```bash
   cp project.config.tpl.json project.config.json
   ```
   Edit `project.config.json` and fill in your own WeChat Mini Program `appid`.

4. Build npm packages:
   - In WeChat DevTools, go to **Tools -> Build npm**

5. Open the project in WeChat DevTools and run it with the Skyline renderer.

## Project Structure

```
├── app.js / app.json / app.wxss   # Mini Program entry and global styles
├── pages/                         # Pages (index, book, bookDetail, memberList, profile, feedback, ticket)
├── components/                    # Shared components (ring-chart, book-card, nav-bar, app-icon, ...)
├── behaviors/                     # Shared behaviors
├── utils/                         # API client, cache, environment config, helpers
├── assets/                        # Static assets
└── scripts/check-api-contract.mjs # Frontend/backend OpenAPI contract check
```

## Tech Stack

- WeChat Mini Program + Skyline rendering engine
- [TDesign MiniProgram](https://tdesign.tencent.com/miniprogram) component library
- Custom Canvas ring chart component

## License

MIT
