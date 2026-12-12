# Mosaic for iPhone

The real Mosaic app, built with Expo (React Native). It uses the same Supabase database as the website, so accounts, logs, likes and follows carry over. The website itself is the `index.html` one folder up; nothing in this folder is served by the website.

## Seeing it on your iPhone

Open it in the free **Expo Go** app. Each change pushed to `main` is published to Expo Go by the GitHub Action in `.github/workflows/app-preview.yml` once the `EXPO_TOKEN` secret and the Expo project ID are set up.

## Running it from a computer (optional)

```bash
cd app
npm install
npx expo start
```

Scan the QR code with the iPhone camera to open it in Expo Go with live reloading.

## Where things are

- `src/app/` are the screens (one file per tab); `src/components/app-tabs.tsx` is the tab bar
- `src/components/` are the pieces (review card, top bar, logo)
- `src/lib/` talks to the database
- `src/constants/theme.ts` has Mosaic's colours and fonts
