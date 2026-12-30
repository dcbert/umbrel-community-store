import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

// The official linter and the list of official ports come from this commit of getumbrel/umbrel-apps.
const OFFICIAL_COMMIT = "ff60d755b0ffb700c2d1e3d75774ea6fbd972fab";

const TOOL_ROOT = path.resolve(import.meta.dirname, "..");
const ROOT = path.resolve(process.argv[2] ?? TOOL_ROOT);
const OFFICIAL = path.join(TOOL_ROOT, ".cache", `umbrel-apps-${OFFICIAL_COMMIT}`);

const GATEWAY_STUB = "services:\n  app_proxy:\n    image: app-proxy-config-only\n";

const errors = [];
const fail = (where, message) => errors.push(`${where}: ${message}`);

function readYaml(file) {
  try {
    return YAML.parse(fs.readFileSync(path.join(ROOT, file), "utf8")) ?? {};
  } catch (error) {
    fail(file, error.message.split("\n")[0]);
    return null;
  }
}

function fetchOfficialStore() {
  if (fs.existsSync(path.join(OFFICIAL, ".tools", "lint-apps.mjs"))) return;
  fs.rmSync(OFFICIAL, { recursive: true, force: true });
  fs.mkdirSync(OFFICIAL, { recursive: true });
  const git = (...args) => execFileSync("git", ["-C", OFFICIAL, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  git("init", "--quiet");
  git("fetch", "--quiet", "--depth", "1", "https://github.com/getumbrel/umbrel-apps", OFFICIAL_COMMIT);
  git("checkout", "--quiet", "FETCH_HEAD");
}

function officialPorts() {
  const ports = new Map();
  for (const app of fs.readdirSync(OFFICIAL)) {
    const manifest = path.join(OFFICIAL, app, "umbrel-app.yml");
    if (!fs.existsSync(manifest)) continue;
    const port = fs.readFileSync(manifest, "utf8").match(/^port:\s*(\d+)/m)?.[1];
    if (port) ports.set(Number(port), app);
  }
  return ports;
}

function appFolders() {
  return fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => ["umbrel-app.yml", "docker-compose.yml"].some((file) => fs.existsSync(path.join(ROOT, name, file))));
}

function checkComposeConfig(app) {
  const exportsFile = path.join(ROOT, app, "exports.sh");
  const script = `
    if [ -f "$EXPORTS_FILE" ]; then . "$EXPORTS_FILE"; fi
    docker compose --project-name "$APP_ID" --file - --file "$COMPOSE_FILE_PATH" config --quiet
  `;
  const result = spawnSync("bash", ["-c", script], {
    encoding: "utf8",
    input: GATEWAY_STUB,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      EXPORTS_FILE: exportsFile,
      COMPOSE_FILE_PATH: path.join(ROOT, app, "docker-compose.yml"),
      APP_ID: app,
      APP_DATA_DIR: `/stub/app-data/${app}`,
      APP_SEED: "stub-seed",
      APP_PASSWORD: "stub-password",
      APP_DOMAIN: "umbrel.local",
      APP_HIDDEN_SERVICE: "stub.onion",
      DEVICE_HOSTNAME: "umbrel",
      DEVICE_DOMAIN_NAME: "umbrel.local",
      UMBREL_ROOT: "/stub",
      TOR_PROXY_IP: "10.21.21.11",
      TOR_PROXY_PORT: "9050",
    },
  });
  const file = `${app}/docker-compose.yml`;
  if (result.error) fail(file, result.error.message);
  else if (result.status !== 0) fail(file, `docker compose config failed: ${result.stderr.trim()}`);
  for (const [, name] of (result.stderr ?? "").matchAll(/\\?"(\w+)\\?" variable is not set/g)) {
    fail(file, `variable ${name} is not set by umbrelOS or exports.sh`);
  }
}

fetchOfficialStore();

const store = readYaml("umbrel-app-store.yml") ?? {};
if (!/^[a-z]+(-[a-z]+)*$/.test(store.id ?? "")) fail("umbrel-app-store.yml", "id must contain only a-z and dashes");
if (typeof store.name !== "string" || store.name.trim() === "") fail("umbrel-app-store.yml", "name is missing");

const apps = appFolders();
if (apps.length === 0) fail("store", "no app folders found");

const usedPorts = officialPorts();
const usedServices = new Map();

for (const app of apps) {
  if (!app.startsWith(`${store.id}-`)) fail(app, `folder name must start with "${store.id}-"`);

  const manifest = readYaml(`${app}/umbrel-app.yml`);
  if (manifest) {
    const file = `${app}/umbrel-app.yml`;
    if (manifest.id !== app) fail(file, `id "${manifest.id}" must be the same as the folder name`);
    if (usedPorts.has(manifest.port)) fail(file, `port ${manifest.port} is already used by ${usedPorts.get(manifest.port)}`);
    usedPorts.set(manifest.port, app);
    const images = [manifest.icon, ...(Array.isArray(manifest.gallery) ? manifest.gallery : [])];
    if (images.some((image) => !String(image).startsWith("https://"))) fail(file, "icon and gallery must be full https:// URLs");
  }

  const compose = readYaml(`${app}/docker-compose.yml`);
  if (compose) {
    const file = `${app}/docker-compose.yml`;
    for (const [service, definition] of Object.entries(compose.services ?? {})) {
      if (service === "app_proxy") continue;
      if (definition?.container_name) fail(file, `remove container_name from ${service}, umbrelOS sets it`);
      if (usedServices.has(service)) fail(file, `service name ${service} is already used by ${usedServices.get(service)}`);
      usedServices.set(service, app);
    }
    checkComposeConfig(app);
  }
}

console.log("Official Umbrel linter:");
const linter = spawnSync(
  process.execPath,
  [path.join(OFFICIAL, ".tools", "lint-apps.mjs"), "--root", ROOT, "--all", "--check-images"],
  { stdio: "inherit" },
);
if (linter.status !== 0) fail("official linter", "failed, see the messages above");

console.log("\nCommunity store checks:");
if (errors.length > 0) {
  for (const error of errors) console.log(`ERROR ${error}`);
  process.exit(1);
}
console.log(`OK, ${apps.length} app(s): ${apps.join(", ")}`);
