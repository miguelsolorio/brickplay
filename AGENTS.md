# Deployment

Always deploy Brickplay through GitHub Actions using `.github/workflows/deploy.yml`.
Push to `main` to publish a change or run `npm run deploy:site` to redeploy the current remote `main`.
Never upload files directly. Verify the workflow succeeded and check the live site after deployment.
