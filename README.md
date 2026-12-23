# Boss of Earth

195 world leaders, one planet. A 12-hour world round, then the top 10 fight a 12-hour final.

## Run it on your computer

```bash
npm install
npm run dev
```

Open http://localhost:3000. No database setup needed: a local one is created and a game starts by itself.
At http://localhost:3000/admin (key: `admin`) you can add fake votes and skip to the end of a round to see the final and the winner screen.

## Put it live

1. Push this folder to GitHub and import it in Vercel.
2. Create a Postgres database (Neon or Supabase) and copy its pooled connection string.
3. Add the variables from `.env.example` in Vercel, then deploy. Tables are created on first load.
4. Go to `/admin` on your live site, enter your `ADMIN_KEY` and press **Start new game**. The 12 hours begin then, or at the time you set.

## Add leader photos

Put images in `public/leaders` named by country code (`in.jpg`, `us.webp`) and redeploy. Anyone without a photo shows their flag and initials.

## Change leaders

Edit `src/data/leaders.json`. The list was taken from Wikipedia's "List of current heads of state and government" on 21 December 2026. Leaders change, so check it before launch.
To add a country, add a row plus a flag at `public/flags/<code>.svg`. If the total changes, update the "195" in `Game.tsx` and `layout.tsx`.

## Rules in the code

- One vote per browser per round (signed cookie, enforced by the database), and at most `MAX_VOTES_PER_IP` per network.
- Votes reset for the final. On a tie, whoever reached the score first is ahead.
- If fewer than 10 countries get votes, the final is filled up from the list alphabetically.
- Clearing cookies or using a private window gives someone a new vote, up to the network limit. For stronger protection, add a CAPTCHA or login.
