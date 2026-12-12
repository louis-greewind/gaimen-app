# Gaimen Kirikae Mock Test (外免切替 模擬テスト)

Offline-first PWA for practising the Japanese foreign-licence conversion written test (○× questions).
Every question can be shown in **日本語 / English / Bahasa Indonesia**, switchable per question.

- Modes: mock exam (timer, pass mark), practice by topic, review mistakes, bookmarks, history
- Vanilla JS + JSON, no build step, so it can be wrapped later with Capacitor for iOS

## Run
```bash
cd app && python3 -m http.server 8123   # open http://localhost:8123
```
Service workers need `localhost` or HTTPS (e.g. GitHub Pages: publish the `app/` folder).

## Data
`app/data/questions.json` schema: `id, topic, answer(bool), text{ja,en,id}, explanation{ja,en,id}, sourceIds, translation{en,id: machine|source}`.
Merge a larger bank: `node app/tools/merge-data.mjs research/questions.json`.
Regenerate icons: `python3 app/tools/make-icons.py`.

## Disclaimer
Unofficial study aid. Questions are original, written from public road rules; machine translations are flagged. Check rules with your local licensing centre.
