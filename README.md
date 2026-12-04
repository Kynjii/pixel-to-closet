# Pixel to Closet

A static soft-goth fashion journal. The GitHub Pages workflow builds a non-commercial design preview with generated photographs and sample posts marked `demo: true`. Preview pages use `noindex, nofollow` and display no Amazon links.

## Local preview

Run `node build.mjs`, then serve `dist/` with any static file server. There are no package dependencies. The relative links also work when the host serves the site from a project subdirectory.

## Posts and live build

`posts.json` is the input that Studio can export to. Each record contains a permanent `slug`, `title`, `description`, `date` (`YYYY-MM-DD`), `category`, `paragraphs`, `image` stem and `imageAlt`. Put original, approved photos in `assets/` as 640px and 1280px WebP files using that stem. Use `outfitDetail: true` for a tighter crop when the garment is centred.

The live build is intended for a host that allows commercial use. Set `SITE_URL` to the final HTTPS origin and run the same build command. Only posts marked `published: true` and supplied with a direct `sourceUrl` on Amazon.de are included. Keep slugs stable when editing. The build emits canonical URLs, post metadata and a sitemap on the configured domain. The GitHub Pages workflow always builds in preview mode.
