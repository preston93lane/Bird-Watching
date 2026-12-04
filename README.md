# Birdbook 🐦

A little field-notebook app for finding birds together. It's a web app, so it installs to an iPhone or Android home screen with no app store.

- **Nearby**: the birds seen around you, filtered to this month or all year, with a count of how many you've spotted
- **Species pages**: photos, male vs. female, nests, eggs, field notes, recordings of calls, a range map, a month slider that shows migration, and closely related birds
- **Map**: tap anywhere to see which birds have been seen there
- **Quiz**: match bird calls to species and earn stickers
- **Notebook**: a shared checklist with stamps and stickers. When one of you spots a new bird, it shows up on the other's phone.

Bird data comes from [iNaturalist](https://www.inaturalist.org) (free, no key). Photos and recordings belong to their iNaturalist contributors, and each one shows its credit.

## 1. Put it online (GitHub Pages)

1. In the repo, go to **Settings → Pages**.
2. Under "Build and deployment", set **Source: Deploy from a branch**, **Branch: `main`**, folder **`/ (root)`**, then **Save**.
3. After about a minute, the app is live at `https://<your-username>.github.io/bird-watching/`.

## 2. Install it on both phones

Open the link, then:
- **iPhone (Safari):** Share → **Add to Home Screen**
- **Android (Chrome):** ⋮ menu → **Add to Home screen** / **Install app**

Allow location access when it asks. That's how it finds the birds near you.

## 3. Share one notebook (optional, ~5 min)

Syncing uses a free [Supabase](https://supabase.com) database.

1. Create a free Supabase project.
2. Open **SQL Editor**, paste in [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
3. Open **Project Settings → API keys** and copy the **Project URL** and the **publishable** (or legacy `anon`) key into [`config.js`](config.js):
   ```js
   export const SUPABASE_URL = 'https://xxxx.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_…';
   ```
4. Commit the change. On your phone, go to **Notebook → Start a shared notebook → Send invite link** and text her the link. Opening it joins her to your notebook.

The notebook code works like a password: only phones that know it can read or write that notebook.

## Personalize

The note that appears the first time she opens the app is `GIFT_NOTE` in [`config.js`](config.js). Edit it, or set it to `''` to turn it off.

## How it's built

There's no build step: plain HTML, CSS and JavaScript modules, plus [Leaflet](https://leafletjs.com) for maps.

```
index.html        app shell + tab bar
config.js         sync keys + gift note
css/              style.css (design system) + one file per screen
js/app.js         router
js/api.js         iNaturalist data (cached)
js/store.js       notebook state + sync logic
js/sync.js        Supabase REST calls
js/ui.js          shared bits: cards, stamps, stickers, confetti, maps
js/views/         nearby, map, species, quiz, notebook
supabase/         database schema
```

To run it locally: `python3 -m http.server` and open http://localhost:8000.
