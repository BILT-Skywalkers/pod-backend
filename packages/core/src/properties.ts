/**
 * Pod's own property IDs. Bilt doesn't always say which property a lease is in: a real one came with only the
 * building's name. So Pod keeps a list of the properties it has seen under each name and matches every sign-in to it.
 */
export interface Property {
  /** Pod's ID for the property. Stored on members and pods as `building_hash`. */
  property_id: string;
  /** Hashes of Bilt's own property ID, and of the city or ZIP, once a lease has included them. */
  bilt_ref?: string;
  place_ref?: string;
}
export type PropertyClues = Pick<Property, "bilt_ref" | "place_ref">;

/**
 * Finds the property for a lease among those with the same name, learning any new detail, or adds one.
 * Null when only a name is known and several properties share it: guessing could send groceries to the wrong building.
 */
export function matchProperty(
  known: Property[],
  clues: PropertyClues,
  new_id: string,
  /** Where this member was last time, which settles a name that has since become ambiguous. */
  current?: string,
): { property_id: string; known: Property[] } | null {
  const same = (k: keyof PropertyClues) => known.find((p) => clues[k] && p[k] === clues[k]);
  const clash = (p: Property, k: keyof PropertyClues) => Boolean(clues[k] && p[k] && p[k] !== clues[k]);
  const possible = known.filter((p) => !clash(p, "bilt_ref") && !clash(p, "place_ref"));
  const samePlace = same("place_ref");
  const hit =
    same("bilt_ref") ??
    (samePlace && possible.includes(samePlace) ? samePlace : undefined) ??
    (possible.length === 1 ? possible[0] : possible.find((p) => p.property_id === current));
  if (hit) {
    const learned = {
      ...hit,
      ...(!hit.bilt_ref && clues.bilt_ref && { bilt_ref: clues.bilt_ref }),
      ...(!hit.place_ref && clues.place_ref && { place_ref: clues.place_ref }),
    };
    return { property_id: hit.property_id, known: known.map((p) => (p === hit ? learned : p)) };
  }
  if (known.length && !clues.bilt_ref && !clues.place_ref) return null;
  return { property_id: new_id, known: [...known, { property_id: new_id, ...clues }] };
}
