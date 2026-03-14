# imot-bg-snapshot

> Fetch a complete snapshot of your [imot.bg](https://imot.bg) adverts via their [Import API](https://api.imot.bg/import_api) — paginated, with full details (IDs) and images (filenames).

[![npm version](https://img.shields.io/npm/v/imot-bg-snapshot.svg)](https://www.npmjs.com/package/imot-bg-snapshot)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## What it does

Walks every page of your imot.bg account (`/adverts/loadall`), then loads the full details for each advert (`/adverts/load`) — including the complete `picts` image list. The result is saved as a single JSON file you can use for analysis, migration, or data matching.

Handles:
- Automatic pagination (imot.bg returns the last page again instead of an empty one — this library detects and stops correctly)
- Sale and Rent categories
- Full image list per advert
- Optional proxy support (needed on servers that can't reach `api.imot.bg` directly)
- Polite request delay to stay within API limits

---

## Requirements

- Node.js ≥ 18
- An active [imot.bg Import API](https://api.imot.bg/import_api) account

---

## Installation

```bash
npm install imot-bg-snapshot
# or for one-off CLI use:
npx imot-bg-snapshot --help
```

---

## CLI usage

```bash
IMOT_BG_USERNAME=your@email.bg \
IMOT_BG_PASSWORD=yourpassword \
npx imot-bg-snapshot --pretty --output snapshot.json
```

Or create a `.env` file in your working directory:

```env
IMOT_BG_USERNAME=your@email.bg
IMOT_BG_PASSWORD=yourpassword
# Optional proxy (if your server can't reach api.imot.bg directly):
# IMOT_BG_PROXY_URL=http://proxy-host:8000
# IMOT_BG_PROXY_AUTH=user:pass
```

Then just run:

```bash
npx imot-bg-snapshot --pretty
```

### Options

| Flag | Default | Description |
|---|---|---|
| `--output`, `-o` | `imot-bg-snapshot.json` | Output file path |
| `--limit`, `-l` | `0` (all) | Fetch only first N adverts (useful for testing) |
| `--delay`, `-d` | `250` | Milliseconds between API requests |

> **Categories fetched by default:** all six — Продажба (1), Наем (2), Купува (3), Търси да наеме (4), Заменя (5), Съквартиранти (6). Pass `categories: [1, 2]` to restrict.
| `--pretty` | off | Pretty-print JSON output |
| `--help`, `-h` | — | Show help |

---

## Programmatic API

```ts
import { fetchImotBgSnapshot } from "imot-bg-snapshot";

const snapshot = await fetchImotBgSnapshot({
  username: process.env.IMOT_BG_USERNAME!,
  password: process.env.IMOT_BG_PASSWORD!,
  // proxyUrl: "http://proxy-host:8000",  // optional
  // limit: 10,                           // optional, 0 = all
  // delay: 250,                          // ms between requests
  // categories: [1, 2, 3, 4, 5, 6],       // default: all — see ImotBgConfig for full list
});

console.log(`Fetched ${snapshot.totalAdverts} adverts`);

for (const advert of snapshot.adverts) {
  console.log(advert.ida, advert.title, `${advert.picts.length} images`);
}
```

### Lower-level functions

```ts
import { login, fetchAdvertsPage, fetchAdvertDetail } from "imot-bg-snapshot";

const token = await login(username, password);
const page1 = await fetchAdvertsPage(token, 1 /* pn */, 1 /* page */);
const detail = await fetchAdvertDetail(token, "1a173628449296465");
```

---

## Output shape

```jsonc
{
  "fetchedAt": "2026-03-14T10:00:00.000Z",
  "totalAdverts": 451,
  "adverts": [
    {
      "ida": "1a173628449296465",
      "code": "RQAYL9a1",
      "pubtime": "1754221850",
      "rub": "1",
      "type_home": "1",
      "price": "83573",
      "town": "4",
      "craion": "577",
      "praion": "",
      "area": "51",
      "extinfo": "Описание на имота...",
      "extri": ["53"],
      "picts": [
        { "file": "1a173628449296465_ow.jpg" },
        { "file": "1a173628449296465_qM.jpg" }
      ],
      "title": "Продава 1-СТАЕН, област Бургас, с. Лозенец",
      "pict": "//cdn3.focus.bg/imot/photosimotbg/1/465/big/1a173628449296465_ow.jpg"
    }
  ]
}
```

> **Note on `picts`:** Only images uploaded via the API (`pubpictslinks`) appear with `.pic` extensions. Images uploaded through the imot.bg web UI appear as `.jpg` files. Both are normalised to bare filenames in the output.

---

## TypeScript types

All types are exported from the package:

```ts
import type {
  ImotBgConfig,
  ImotBgSnapshot,
  ImotBgAdvert,
  ImotBgPicture,
  FetchProgress,
} from "imot-bg-snapshot";
```

---

## License

MIT
