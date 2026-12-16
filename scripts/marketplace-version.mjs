import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const extensionId = `${manifest.publisher}.${manifest.name}`;

function stableVersion(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Expected a stable version, received ${version}`);
  }
  return version.split(".").map(Number);
}

function compareVersions(left, right) {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

async function packageExists(version) {
  const gallery = "https://marketplace.visualstudio.com/_apis/public/gallery";
  const path = `publishers/${manifest.publisher}/vsextensions/${manifest.name}/${version}/vspackage`;
  const response = await fetch(`${gallery}/${path}`, {
    headers: { Range: "bytes=0-0", "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(20_000),
  });
  await response.body?.cancel();
  if (response.status === 404) return false;
  if (!response.ok) throw new Error(`Marketplace package check for ${version} failed with HTTP ${response.status}`);
  return true;
}

const declared = stableVersion(manifest.version);
const response = await fetch("https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery", {
  method: "POST",
  headers: {
    Accept: "application/json;api-version=7.2-preview.1",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    filters: [{ criteria: [{ filterType: 7, value: extensionId }], pageNumber: 1, pageSize: 1 }],
    flags: 512,
  }),
  signal: AbortSignal.timeout(20_000),
});

if (!response.ok) throw new Error(`Marketplace version query failed with HTTP ${response.status}`);
const { results } = await response.json();
const extension = results.flatMap(result => result.extensions).find(item =>
  item.publisher.publisherName === manifest.publisher && item.extensionName === manifest.name);
const latest = extension?.versions[0]?.version;
if (!latest) throw new Error(`Marketplace did not return a version for ${extensionId}`);

const published = stableVersion(latest);
const next = compareVersions(declared, published) > 0
  ? declared
  : [published[0], published[1], published[2] + 1];
// A VSIX can be downloadable before the public version list has caught up.
while (await packageExists(next.join("."))) next[2]++;
console.log(next.join("."));
