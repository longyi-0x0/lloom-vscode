const { readFileSync, realpathSync, statSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname, resolve } = require("node:path");

const maxBytes = 8 * 1024 * 1024;
const isLloomFile = path => /\.lloom$/i.test(path);
const relativePath = /^\.\.?\//;
const packageSubpath = /^(?:@[\w.-]+\/)?[\w-][\w.-]*(?:\/[\w-][\w.-]*)+$/;

function importOptions(path, readOpenSource = () => undefined) {
  const loaded = new Map();
  return {
    id: path,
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
