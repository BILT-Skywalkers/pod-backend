const TINT: Record<string, string> = {
  produce: "#FFF6D6",
  dairy: "#E8EEFF",
  bakery: "#F7EDDD",
  household: "#E6F6EA",
  pantry: "#F1E7DC",
  drinks: "#E3F3F8",
  snacks: "#FFEBDD",
  frozen: "#E6F1FB",
};
export const tint = (category: string) => TINT[category] ?? "#F5F5F5";

/** A product's photo on its category's color. Decorative: the name is always beside it. */
export function Photo({ id, category, box }: { id: string; category: string; box: number }) {
  return (
    <div className="photo" style={{ width: box, height: box, background: tint(category) }}>
      <img src={`/products/${id}.webp`} alt="" loading="lazy" />
    </div>
  );
}
