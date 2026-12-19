# Deployment

Always deploy Brickplay through GitHub Actions using `.github/workflows/deploy.yml`.
Push to `main` to publish a change or run `npm run deploy:site` to redeploy the current remote `main`.
Never upload files directly. Verify the workflow succeeded and check the live site after deployment.

# Set catalog

For a complete list or count of the sets in the local Brickplay player, read and parse every entry in `public/library.json`. The frontend (`src/main.js` and `src/books.js`) uses this catalog for the set picker. Report the exact `id` and `title` fields and verify that the number of listed rows equals the array length. `data/*.md` contains supplementary reconstruction notes for a subset of the sets. If the question concerns the published site specifically, use the published `library.json` at the site URL or the export allowlist in `scripts/build-site.mjs`. State the scope of the inventory.
