# dcbert Community App Store for Umbrel

A [community app store](https://github.com/getumbrel/umbrel-community-app-store) for [umbrelOS](https://umbrel.com). Apps are tested here on a real Umbrel first. Some of them may move to the [official Umbrel App Store](https://github.com/getumbrel/umbrel-apps) later.

Umbrel does not review the apps in community stores. Expect test versions here.

## Apps

| App | ID | Port | Notes |
|---|---|---|---|
| [MinerSentinel (Test)](https://github.com/dcbert/miner-sentinel) | `dcbert-miner-sentinel` | 3083 | Test channel. The normal version, `miner-sentinel`, is in the official store |

## Add this store to your Umbrel

1. Open the **App Store** in umbrelOS.
2. Open the menu with the three dots and choose **Community App Stores**.
3. Paste this URL and click **Add**:

   ```text
   https://github.com/dcbert/umbrel-community-store
   ```

4. Open the store and install an app.

umbrelOS looks for changes in the store about every 5 minutes. A new app version then appears as an update. The repository must be public, because umbrelOS downloads it without a login.

## Add an app

1. Publish the images for `linux/amd64` and `linux/arm64` in a public registry.
2. Create a folder named `dcbert-<app>`. The folder name and the `id` in the manifest must be the same.
3. Write `umbrel-app.yml`:
   - `port` must be free in this store and in the official store.
   - `icon` and `gallery` are full `https://` URLs. Use a tag in the URL, not a branch, so that the pictures do not change later.
   - `submission` is the URL of the repository of the app.
4. Write `docker-compose.yml`:
   - Pin each image: `name:tag@sha256:<digest>`. Get the digest with `docker buildx imagetools inspect name:tag`.
   - `APP_HOST` is `<app-id>_<service>_1`, for example `dcbert-miner-sentinel_ms-test-frontend_1`.
   - Keep all data in `${APP_DATA_DIR}/data`. Add an empty `.gitkeep` file for each folder that must exist.
   - Do not set `container_name`. umbrelOS sets it.
   - Give the services unusual names, not `backend` or `db`. See the next section.
5. If the app needs `exports.sh`, start each variable with `APP_DCBERT_`. The variables of all apps share one space.
6. Run the checks, add the app to the table above, and push to `main`.

The [packaging guide of Umbrel](https://github.com/getumbrel/umbrel-apps/blob/master/.agents/skills/umbrel-package-app/SKILL.md) explains every field.

### Why service names matter

All apps on an Umbrel share one Docker network. Docker also gives each container its service name as a network name. If two apps have a service called `backend`, then `http://backend:8000` can reach the wrong app. For this reason:

- each service here has its own name, such as `ms-test-backend`;
- services call each other by the full container name, such as `dcbert-miner-sentinel_ms-test-backend_1`.

The frontend of MinerSentinel reads the name of its backend from `BACKEND_HOST`. If a name is fixed inside an image, change it in `command`.

## Update an app

1. Publish the new images.
2. Change the tag and the digest of each image in `docker-compose.yml`.
3. Change `version` and `releaseNotes` in `umbrel-app.yml`. umbrelOS offers an update only when `version` changes. For a test build use a version such as `1.4.0-test.1`.
4. Update the tag in the `icon` and `gallery` URLs if the pictures changed.
5. Run the checks and push to `main`.
6. On the Umbrel, update the app, open it, restart it, and check that the data is still there.

## Run the checks

You need Node.js 22 or newer, Git and Docker with Compose.

```sh
npm ci
npm run validate
```

Do not run it on a pull request that you have not read: it runs the `exports.sh` files.

The script runs the official Umbrel linter, which also checks that each image digest exists for both processor types. It then checks the rules of this store: ID prefix, folder names, picture URLs, ports, service names, and `docker compose config`. GitHub Actions runs the same script.

The linter and the list of official ports come from one fixed commit of `getumbrel/umbrel-apps`. To use a newer one, change `OFFICIAL_COMMIT` in `scripts/validate.mjs`.

## Move an app to the official store

Umbrel asks developers to open a pull request only for apps that people already use. For a young app, open an [app request](https://github.com/getumbrel/umbrel-apps/issues/new?template=app-request.yml) or keep it here.

1. Copy the folder to a fork of `getumbrel/umbrel-apps` and remove the prefix from its name: `dcbert-<app>` becomes `<app>`.
2. Remove the prefix everywhere in the files: `id`, `APP_HOST`, container names, and the variables in `exports.sh`.
3. In `umbrel-app.yml`:
   - remove `icon` and set `gallery: []`. The Umbrel team makes these pictures;
   - set `releaseNotes: ""` for a new app;
   - set `submission` to the URL of the pull request;
   - remove the text about the test channel from `name`, `tagline` and `description`;
   - choose another port if the test version stays in this store.
4. Run `npm run lint:apps -- <app> --check-images` in the fork.
5. Open the pull request with screenshots and the logo.

The official app is a different app for umbrelOS, because the ID is different. Data does not move from the test version to the official version.
