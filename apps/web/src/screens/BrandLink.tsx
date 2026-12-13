/* 7b Paste a link: shows that one product, the same as searching the brand */
import { useState } from "react";
import { LinkIcon } from "../components/Icon.tsx";
import { Loading, Notice } from "../components/Status.tsx";
import { Button, Screen, TopBar } from "../components/ui.tsx";
import { api, type Brand, type Visit } from "../lib/api.ts";
import { useApi } from "../lib/useApi.ts";
import { BagBanner, BrandHero, Finds, type Added } from "./Brand.tsx";

const names = (brands: Brand[]) =>
  brands.length > 1
    ? `${brands
        .slice(0, -1)
        .map((b) => b.name)
        .join(", ")} or ${brands[brands.length - 1]!.name}`
    : (brands[0]?.name ?? "a brand");

export function BrandLink() {
  const { data, error, load } = useApi<{ brands: Brand[] }>("/brands");
  const [url, setUrl] = useState("");
  const [visit, setVisit] = useState<Visit | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (visit && data) {
    const brand = data.brands.find((b) => b.id === visit.store);
    if (brand)
      return (
        <Screen label={brand.name} className="scr--pad brand-store" overlay={<BagBanner brand={brand} added={added} />}>
          <TopBar back="/brands" backLabel="Back to brands" title={brand.name} />
          <BrandHero brand={brand} />
          <Finds brand={brand} first={visit} onAdded={setAdded} />
        </Screen>
      );
  }

  const open = () => {
    if (!url.trim() || opening) return;
    setProblem(null);
    setOpening(true);
    api<Visit>("/brands/visits", "POST", { url: url.trim() })
      .then(setVisit, (e: Error) => setProblem(e.message))
      .finally(() => setOpening(false));
  };
  const example = data?.brands[1] ?? data?.brands[0];

  return (
    <Screen label="Add a link" className="scr--pad">
      <TopBar back="/brands" backLabel="Back to brands" title="Add a link" />
      {!data ? (
        <Loading error={error} retry={load} />
      ) : (
        <form
          style={{ display: "contents" }}
          onSubmit={(e) => {
            e.preventDefault();
            open();
          }}
        >
          <div className="sub" style={{ marginTop: 8, fontSize: 14, lineHeight: 1.45 }}>
            Found something at {names(data.brands)}? Paste the product link to see its price and sizes here and add it
            to your bag.
          </div>
          <label className="field">
            <span className="field__label">Product link</span>
            <span className="field__box">
              <LinkIcon size={18} color="#6B6B6B" />
              <input
                type="text"
                inputMode="url"
                autoComplete="off"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                aria-label="Product link"
                placeholder={example ? `${example.host.replace("www.", "")}/products/…` : "Paste a product link"}
              />
            </span>
          </label>
          {opening && (
            <p className="sub" role="status" style={{ marginTop: 14 }}>
              Getting your item…
            </p>
          )}
          {problem && (
            <div style={{ marginTop: 14 }}>
              <Notice>{problem}</Notice>
            </div>
          )}
          <div style={{ marginTop: 16, fontSize: 13, color: "#6B6B6B", lineHeight: 1.45 }}>
            Pod checks the price and size on the brand's own page before anything goes in your bag. Brand items are
            bought on the brand's site, not in the building cart.
          </div>
          <Button type="submit" variant="dark" style={{ marginTop: "auto" }} disabled={!url.trim() || opening}>
            Continue
          </Button>
        </form>
      )}
    </Screen>
  );
}
