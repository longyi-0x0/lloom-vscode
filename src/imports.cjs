const { readFileSync, realpathSync, statSync } = require("node:fs");
const { dirname, resolve } = require("node:path");

const maxBytes = 8 * 1024 * 1024;
const isLloomFile = path => /\.lloom$/i.test(path);

function importOptions(path, readOpenSource = () => undefined) {
  const loaded = new Map();
  return {
    id: path,
    resolveImport(specifier, importer) {
      if (!/^\.\.?\//.test(specifier) || !isLloomFile(specifier)) return;

      const id = resolve(dirname(importer), specifier);
      if (!loaded.has(id)) {
        try {
          const target = realpathSync(id);
          if (!isLloomFile(target)) return;
          const info = statSync(target);
          if (!info.isFile() || info.size > maxBytes) return;
          const source = readOpenSource(id) ?? readOpenSource(target) ?? readFileSync(target, "utf8");
          loaded.set(id, source);
        } catch {
          return;
        }
      }
      return { id, source: loaded.get(id) };
    },
  };
}

module.exports = { importOptions };
