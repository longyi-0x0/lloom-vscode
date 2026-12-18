import { readDocuments, readSourceRegions } from "@lonyi/lloom-core";
import { renderComponentPreview } from "@lonyi/lloom-ui/preview";

const lineAt = (source, offset) => source.slice(0, offset).split("\n").length;

function regionLine(source, start, definition) {
  // readSourceRegions also includes the leading doc comments and annotations.
  const tokens = /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|[\p{L}_][\p{L}\p{N}_-]*|[@()]/gu;
  let previous;
  for (const match of definition.matchAll(tokens)) {
    const [token] = match;
    if (token.startsWith("//") || token.startsWith("/*")) continue;
    if (token === "region" && previous !== "@") return lineAt(source, start + match.index);
    previous = token;
  }
  return lineAt(source, start);
}

function diagnosticLine(source, regions, message) {
  if (!regions) {
    const match = message.match(/^第(\d+)行第\d+列：/);
    return match ? Number(match[1]) : undefined;
  }

  const missing = message.match(/^无法解析导入 (.+)$/);
  if (!missing) return;
  for (const match of source.matchAll(/^[ \t]*import\s+\{[^}]*\}\s*from\s*("(?:\\.|[^"\\])*")/gm)) {
    if (match[1] === JSON.stringify(missing[1])) return lineAt(source, match.index);
  }
}

export function buildCatalog(path, source, options) {
  const diagnostics = [];
  const sizeProblems = new Map();
  let regions;
  let documents;
  let problem;

  try {
    regions = readSourceRegions(source);
    const parsed = readDocuments(source, {
      ...options,
      onRegionSizeError(error, moduleId) {
        const location = error.message.match(/^第(\d+)行：([^ ]+)/);
        const local = !moduleId || moduleId === options?.id || moduleId === path;
        diagnostics.push({ path: local ? path : moduleId,
          line: location ? Number(location[1]) : undefined, message: error.message });
        if (local && location) sizeProblems.set(location[2], error.message);
      },
    });
    documents = new Map(parsed.map(document => [document.id, document]));
  } catch (error) {
    problem = error.message;
    diagnostics.push({ path, line: diagnosticLine(source, regions, problem), message: problem });
  }

  const components = (regions ?? []).map(region => {
    const document = documents?.get(region.id);
    const [start, end] = region.range;
    const definition = source.slice(start, end);
    const line = regionLine(source, start, definition);
    const group = region.annotations?.find(annotation => annotation.name === "gallery")?.argument;
    const component = {
      id: region.id,
      name: region.name ?? region.id,
      path,
      group: typeof group === "string" ? group.split("/").map(segment => segment.trim()).filter(Boolean) : [],
      description: region.description,
      width: document?.width,
      height: document?.height,
      line,
      source: definition,
      problem: sizeProblems.get(region.id) ?? problem,
      states: region.states.map(state => ({
        id: state.id,
        name: state.name,
        firstLine: lineAt(source, state.range[0]),
        lastLine: lineAt(source, state.range[1] - 1),
      })),
    };

    if (document) {
      for (const item of component.states.length ? component.states : [component]) {
        try {
          item.preview = renderComponentPreview(document, item === component ? undefined : item.id);
        } catch (error) {
          item.problem = error.message;
          diagnostics.push({ path, line: item.firstLine ?? line, message: item.problem });
        }
      }
    }
    return component;
  });

  return { components, diagnostics };
}
