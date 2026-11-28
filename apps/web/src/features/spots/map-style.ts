import type { StyleSpecification } from "maplibre-gl";

export const OPENFREEMAP_BASEMAP_STYLE_URL =
  "https://tiles.openfreemap.org/styles/positron";

let cachedStylePromise: Promise<StyleSpecification | string> | null = null;

function patchFilterNode(node: unknown): unknown {
  if (!Array.isArray(node)) return node;
  // OpenFreeMap Positron compares `["get", "ref_length"]` directly to numbers, which emits
  // console warnings in MapLibre when vector tile features omit `ref_length` (null).
  if (
    node.length === 3 &&
    Array.isArray(node[1]) &&
    node[1][0] === "get" &&
    node[1][1] === "ref_length" &&
    typeof node[2] === "number"
  ) {
    return [node[0], ["coalesce", node[1], 999], node[2]];
  }
  return node.map(patchFilterNode);
}

/**
 * Fetches and caches the OpenFreeMap Positron style JSON with null-safe shield filters,
 * falling back to the style URL if offline or blocked.
 */
export function loadPositronMapStyle(): Promise<StyleSpecification | string> {
  if (typeof window === "undefined") {
    return Promise.resolve(OPENFREEMAP_BASEMAP_STYLE_URL);
  }
  if (!cachedStylePromise) {
    cachedStylePromise = fetch(OPENFREEMAP_BASEMAP_STYLE_URL)
      .then(async (res) => {
        if (!res.ok) return OPENFREEMAP_BASEMAP_STYLE_URL;
        const json = (await res.json()) as StyleSpecification;
        if (json && Array.isArray(json.layers)) {
          json.layers = json.layers.map((layer) => {
            if ("filter" in layer && layer.filter) {
              return {
                ...layer,
                filter: patchFilterNode(layer.filter) as typeof layer.filter,
              };
            }
            return layer;
          });
        }
        return json;
      })
      .catch(() => OPENFREEMAP_BASEMAP_STYLE_URL);
  }
  return cachedStylePromise;
}
