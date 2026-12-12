/* 7b Or paste a cart link */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, LinkIcon } from "../components/Icon.tsx";
import { Button, PodTip, Screen, TopBar } from "../components/ui.tsx";
import { ZARA } from "../lib/data.ts";
import { usd } from "../lib/format.ts";
import { Art } from "../components/Art.tsx";

const isZaraCart = (url: string) => /(^|\/\/|\.)zara\.com\/.*cart/i.test(url.trim());

export function CartLink() {
  const navigate = useNavigate();
  const [url, setUrl] = useState(ZARA.shareLink);
  const found = isZaraCart(url);
  const item = ZARA.item;

  return (
    <Screen label="Add a cart link" className="scr--pad">
      <TopBar back="/brands" backLabel="Back to brands" title="Add a cart link" />
      <div className="sub" style={{ marginTop: 8, fontSize: 14, lineHeight: 1.45 }}>
        Already have a bag on a brand's site? Share it to Pod from your browser, or paste the cart link here.
      </div>
      <label className="field">
        <span className="field__label">Cart link</span>
        <span className="field__box">
          <LinkIcon size={18} color="#6B6B6B" />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label="Cart link"
            inputMode="url"
            autoComplete="off"
          />
        </span>
      </label>

      {found ? (
        <>
          <div className="found">
            <Check size={16} />
            Found your {ZARA.name} bag
          </div>
          <div className="card" style={{ marginTop: 10, padding: "4px 14px" }}>
            <div className="found__item">
              <div className="art-tile" style={{ width: 52, height: 64, borderRadius: 8, background: "#F8E6E3" }}>
                <Art name="knit" size={38} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 500 }}>{item.name}</div>
                <div className="sub">
                  {item.color}, {item.size}
                </div>
              </div>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{usd(item.price)}</span>
            </div>
            <div className="found__total">
              <span className="muted">Bag total</span>
              <strong>{usd(item.price * item.qty)}</strong>
            </div>
          </div>
          <PodTip logo={[34, 36]} padding="14px" style={{ marginTop: 16 }}>
            <strong>Best match: free shipping on $50+.</strong>{" "}
            <span className="muted">No {ZARA.name} cart in your building yet, so yours would start one.</span>
          </PodTip>
          <div style={{ marginTop: 16, fontSize: 13, color: "#6B6B6B", lineHeight: 1.45 }}>
            Pod checks prices and sizes against {ZARA.domain} before the order goes in. If anything changes, we ask you
            first.
          </div>
        </>
      ) : (
        <div className="sub" style={{ marginTop: 18, fontSize: 14, lineHeight: 1.45 }} role="status">
          {url.trim()
            ? "That doesn't look like a cart link. Open your bag on the brand's site and copy the link from the share menu."
            : "Paste a cart link, like zara.com/us/en/shop/cart?share=…"}
        </div>
      )}

      <Button
        variant="dark"
        style={{ marginTop: "auto" }}
        disabled={!found}
        onClick={() => {
          navigate("/brands/zara/review");
        }}
      >
        Continue
      </Button>
    </Screen>
  );
}
