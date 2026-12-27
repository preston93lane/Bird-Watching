# Birdbook 🐦

A little field-notebook app for finding birds together. It's a web app, so it installs to an iPhone or Android home screen with no app store.

- **Nearby**: the birds seen around you, filtered to this month or all year, with a count of how many you've spotted
- **Species pages**: photos, male vs. female, nests, eggs, field notes, recordings of calls, a range map, a month slider that shows migration, and closely related birds
- **Map**: tap anywhere to see which birds have been seen there
- **Quiz**: call → bird, photo → name, or photo → call, with local or worldwide birds; earn stickers
- **Notebook**: a shared checklist with stamps, stickers and your own photos. When one of you spots a new bird, it shows up on the other's phone.

Bird data comes from [iNaturalist](https://www.inaturalist.org) (free, no key). Photos and recordings belong to their iNaturalist contributors, and each one shows its credit.

## 1. Open it

It's live at **https://preston93lane.github.io/Bird-Watching/**

GitHub Pages serves the `gh-pages` branch. The `Publish site` workflow copies `main` onto it on every push, so just commit to `main`, and changes go live about a minute later.

## 2. Install it on both phones

Open the link, then:
- **iPhone (Safari):** Share → **Add to Home Screen**
- **Android (Chrome):** ⋮ menu → **Add to Home screen** / **Install app**

Allow location access when it asks. That's how it finds the birds near you.

## 3. Share one notebook

Syncing is already connected to your Supabase project (table `birdbook_entries`, see [`supabase/schema.sql`](supabase/schema.sql)).

1. On your phone, open **Notebook**, type your name, then tap **Start a shared notebook → Send invite link**.
2. Text her the link. Opening it joins her phone to the same notebook.

The notebook code works like a password: only phones that know it can read or write that notebook. Each phone also keeps its own full copy.

**Staying awake:** Supabase pauses free projects after about a week with no activity. The `Keep database awake` workflow reads the table once a day so that never happens. If it ever does pause, open the Supabase dashboard and click **Resume project**. Nothing is lost.

## Personalize

The note that appears the first time she opens the app is `GIFT_NOTE` in [`config.js`](config.js). Edit it, or set it to `''` to turn it off.

## Photo ID

**Identify a photo** on the Nearby screen sends your picture to the Supabase function `supabase/functions/identify`, which asks Google Gemini. It needs the `GEMINI_API_KEY` secret in Supabase. It reads the photo’s date and location when the phone includes them, and otherwise asks. Only notebooks listed in `birdbook_id_allowed` (see `supabase/schema.sql`) can use it. On Gemini's free tier, Google may use photos to improve its products.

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
