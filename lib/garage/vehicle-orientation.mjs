// Orientation is resolved from approved artwork only: never by warping,
// stretching or perspective-transforming a canonical sprite.
//
// Terms kept apart deliberately:
//   heading      — where the vehicle points, in degrees: 0 faces screen-right,
//                  180 faces screen-left, 90 faces the viewer, 270 faces away.
//   travel       — the signed screen-x direction a positive distance moves the
//                  vehicle (side profiles only); derived from heading.
//   view         — which approved image set paints that heading.
//   mechanics    — which mechanical components that view can animate.
//
// Today every approved pack is a canonical side profile (manifest `facing`,
// mirrored about the ground anchor for the opposite side, as each manifest's
// `coordinateSpace` specifies). A future directional library can declare
// `views: [{ heading, base, patchAtlas, patches, frames, mechanics }]` in the
// manifest; it is admitted here without changing the driving simulation, which
// only ever reads `travel`. Headings without approved art resolve to
// `{ supported: false }` rather than to a nearby or distorted image.

export const SIDE_HEADINGS = Object.freeze({ right: 0, left: 180 })
export const normalizeHeading = h => ((Math.round(h) % 360) + 360) % 360

/** Approved views keyed by heading. The canonical side and its mirror are implicit. */
export function approvedViews(manifest) {
  const canonical = SIDE_HEADINGS[manifest.facing === 'right' ? 'right' : 'left']
  const mechanics = Object.entries(manifest.capabilities ?? {}).filter(([k, v]) => v === true && !['driving', 'characterEntry', 'turningPerspective'].includes(k)).map(([k]) => k)
  const views = new Map([
    [canonical, { heading: canonical, source: 'canonical', mirror: false, mechanics }],
    [normalizeHeading(canonical + 180), { heading: normalizeHeading(canonical + 180), source: 'canonical', mirror: true, mechanics }],
  ])
  for (const view of manifest.views ?? []) {
    const heading = normalizeHeading(view.heading)
    if (!views.has(heading)) views.set(heading, { ...view, heading, source: 'directional', mirror: false, mechanics: view.mechanics ?? [] })
  }
  return views
}

export function resolveOrientation(manifest, heading) {
  const h = normalizeHeading(heading), view = approvedViews(manifest).get(h)
  if (!view) return { supported: false, heading: h }
  // Only exact side profiles travel along the screen's x axis.
  const travel = h === 0 ? 1 : h === 180 ? -1 : 0
  return { supported: true, heading: h, travel, ...view }
}

export const availableHeadings = manifest => [...approvedViews(manifest).keys()].sort((a, b) => a - b)

/**
 * Inspection rotation is offered only when approved art exists beyond the two
 * side profiles. Both current vehicles declare none (`turningPerspective:
 * false` on the 993), so the control stays hidden.
 */
export const rotationAvailable = manifest => availableHeadings(manifest).length > 2
