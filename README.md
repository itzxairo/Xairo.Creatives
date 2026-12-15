# XAIRO portfolio

Static portfolio site hosted on **GitHub Pages**. No Supabase and no Vercel: text content lives in
this repo, media files live in a GitHub Release, and a GitHub Action builds and publishes the site
on every push to `main`.

## Where things are

```
index.html            One overflow page: hero → projects → about → contact (the original layout)
work.html             Standalone Projects page
about.html            Standalone About page
contact.html          Standalone Contact page
studio.html           Local-only content editor (never deployed)

sections/             Each section written once, reused by the pages above
  header.html  hero.html  work.html  about.html  contact.html  footer.html

content/portfolio.json   Projects, portfolio groups and social links (committed)
public/media/            Videos, images, posters and logos (NOT committed — kept in the "media" release)

src/styles.css        The site's design (unchanged look)
src/site/             Page scripts: common.js (animations, background art) + sections/work.js, sections/contact.js
src/studio/           The Studio editor (React)
server/               Dev-server plugins: section includes + the local Studio API
shared/               Code used by both the site and the Studio
```

Pages pull in sections with `<!-- @include sections/work.html -->`; the build turns that into plain HTML.
Header links point at the standalone pages; on the one-page `index.html` they scroll to the section instead.

## Edit content (Studio)

```powershell
npm install
npm run studio
```

This opens `http://localhost:5173/studio.html`. Add projects (video files are converted to web MP4
in the browser, max 50 MB after conversion), YouTube/TikTok/Vimeo links, groups and social links.
Edits are written to `content/portfolio.json` and `public/media/`. An open portfolio tab refreshes
by itself when you save.

The Studio only runs on your computer: there is no login because nothing online can write to the site.

## Publish

```powershell
npm run media:push
```

```powershell
git add -A
git commit -m "Update portfolio"
git push
```

`media:push` uploads any new media your content uses to the GitHub Release named `media` (it is
created the first time) and deletes release files nothing uses anymore. Media is never committed:
`public/media/` is in `.gitignore`, so `git add -A` only picks up `content/portfolio.json`.

The **Deploy to GitHub Pages** workflow then runs `media:pull` to download that media into the
build and publishes the site in about a minute. If content points at a file that is not in the
release, the deploy stops with a message instead of publishing broken players.

On a new computer, run `npm run media:pull` after cloning to get the media back for the Studio.

One-time setup on GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
The site is then at `https://<your-user>.github.io/<repo-name>/`.

## Other commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Site + Studio dev server |
| `npm run build` | Builds the public pages into `dist/` |
| `npm run preview` | Serves the built `dist/` locally |
| `npm test` | Unit tests |
| `npm run media:push` | Upload new media to the `media` release, remove unused files |
| `npm run media:pull` | Download the media the content uses into `public/media/` |
| `npm run import:supabase` | One-time copy of the old Supabase projects, socials and media into this repo (needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`; the Supabase project must not be paused). Overwrites `content/portfolio.json`. |

Both `media:push` and `media:pull` use the GitHub CLI (`gh auth login` once). Release files can be up
to 2 GB each (the Studio caps them at 50 MB); keep the whole site under the 1 GB GitHub Pages limit.

GitHub Pages on a **private** repository needs a paid GitHub plan (Pro, Team or Enterprise). On a free
account, make the repository public.
