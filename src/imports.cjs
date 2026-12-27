const { readFileSync, realpathSync, statSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname, resolve } = require("node:path");
const { readDesignProject, projectSizeResolver } = require("lloom-project-config");
const { findProjectConfig } = require("lloom-project-discovery");

const maxBytes = 8 * 1024 * 1024;
const isLloomFile = path => /\.lloom$/i.test(path);
const relativePath = /^\.\.?\//;
const packageSubpath = /^(?:@[\w.-]+\/)?[\w-][\w.-]*(?:\/[\w-][\w.-]*)+$/;

function importOptions(path, readOpenSource = () => undefined) {
  const loaded = new Map();
  const sizes = new Map();
  return {
    id: path,
    resolveRegionSize(region, importer) {
      const config = findProjectConfig(importer ?? path);
      if (!config) return projectSizeResolver()(region);
      if (!sizes.has(config)) {
        const source = readOpenSource(config) ?? readFileSync(config, "utf8");
        sizes.set(config, projectSizeResolver(readDesignProject(source).platforms));
      }
      return sizes.get(config)(region);
    },
    resolveImport(specifier, importer) {
      if (!isLloomFile(specifier)) return;

      try {
        const isRelative = relativePath.test(specifier);
        if (!isRelative && !packageSubpath.test(specifier)) return;
        const id = isRelative
          ? resolve(dirname(importer), specifier)
          : createRequire(importer).resolve(specifier);
        if (!loaded.has(id)) {
          const target = realpathSync(id);
          if (!isLloomFile(target)) return;
          const info = statSync(target);
          if (!info.isFile() || info.size > maxBytes) return;
          const source = readOpenSource(id) ?? readOpenSource(target) ?? readFileSync(target, "utf8");
          loaded.set(id, source);
        }
        return { id, source: loaded.get(id) };
      } catch {
        return;
      }
    },
  };
}

module.exports = { importOptions };
