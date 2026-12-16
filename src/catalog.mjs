import { readDocuments, readSourceRegions } from "@lonyi/lloom-core";
import { renderPlan } from "@lonyi/lloom-renderer-svg";

const lineAt = (source, offset) => source.slice(0, offset).split("\n").length;

export function buildCatalog(path, source, options) {
  const diagnostics = [];
  let regions;
  let documents;
  let problem;

  try {
    regions = readSourceRegions(source);
    documents = new Map(readDocuments(source, options).map(document => [document.id, document]));
  } catch (error) {
    problem = error.message;
    diagnostics.push({ path, message: problem });
  }

  const components = (regions ?? []).map(region => {
    const document = documents?.get(region.id);
    const [start, end] = region.range;
    const line = lineAt(source, start);
    const group = region.annotations?.find(annotation => annotation.name === "gallery")?.argument;
    const component = {
      id: region.id,
      name: region.name ?? region.id,
      path,
      group: group?.split("/").map(segment => segment.trim()).filter(Boolean) ?? [],
      description: region.description,
      width: document?.width,
      height: document?.height,
      line,
      source: source.slice(start, end),
      problem,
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
          item.preview = renderPlan(document, { state: item === component ? undefined : item.id });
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
