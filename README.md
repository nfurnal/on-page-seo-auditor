# On-Page SEO Auditor

A lightweight web app for auditing a live page URL and generating high-level recommendations strictly from an on-page SEO perspective.

## What it does

- Audits any live URL through the local backend
- Checks title tags, meta descriptions, canonicals, robots directives, copy depth, images, and links
- Extracts and visualizes the page's heading tree
- Generates high-level recommendations based on the page markup and content only

## Run it

```bash
python3 server.py
```

Then open [http://localhost:4173](http://localhost:4173).

## Make it public

The simplest path is [Render](https://render.com/):

1. Put this project in a GitHub repo.
2. Create a new Web Service in Render and point it at that repo.
3. Render will detect [`render.yaml`](/Users/nfurnal/Documents/SEO%20apps/render.yaml) and run `python3 server.py`.
4. Once deployed, you'll get a public `onrender.com` URL you can share.

The server now binds to `0.0.0.0`, which is required for public hosting.

## Backend endpoints

- `/api/page-audit` fetches a live page and returns the on-page SEO audit
