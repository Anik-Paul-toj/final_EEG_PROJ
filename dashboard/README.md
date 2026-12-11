# EEG screening dashboard

Research prototype, not a diagnostic device. Without `MODEL_API_URL` the results are made up (demo mode).

    npm install
    npm run dev      # http://127.0.0.1:3000
    npm test

## Alerts
Copy `.env.example` to `.env.local`, fill in the channels you want, set `ALERTS_LIVE=true`, restart.
LOW sends nothing. RE-RECORD emails the technician; Google Chat, Telegram and WhatsApp use the same destination for every status.

`npm run test-alert` sends one demo REVIEW alert to every configured channel.

## Connecting the model
Set `MODEL_API_URL` to a service that accepts a multipart `file` field and returns:

    { "windowProbs": [0.7], "totalWindows": 299, "repairedChannels": [],
      "features": [{ "name": "Alpha power", "channels": ["O1"], "direction": "lower" }] }

The service must check channels and run the same preprocessing as training.

## Not included
Login, a database, and file content checks. It listens on this computer only; do not host it publicly as it is.

## Telegram bot
`npm run bot` (keep it running) answers /menu, /latest, /cases, /pending, /case, /ack, /stats and /about, only in TELEGRAM_CHAT_ID.
Acknowledgements are saved in data/acks.json and appear on the web dashboard within 5 seconds.
