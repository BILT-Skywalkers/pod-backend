/* 7 Shop on the brand's site  ·  8 Pod picks up your bag */
import { Link, useNavigate } from "react-router-dom";
import { Close, Lock, More } from "../components/Icon.tsx";
import { PodLogoOnDark } from "../components/PodLogo.tsx";
import { ButtonLink } from "../components/ui.tsx";
import { ZARA, zaraQuote } from "../lib/data.ts";
import { usd } from "../lib/format.ts";
import { Art } from "../components/Art.tsx";

export function BrandBrowser({ bag }: { bag: boolean }) {
  const navigate = useNavigate();
  const { left } = zaraQuote();

  // The page area stands in for the brand's real site. Tapping it simulates
  // adding the item to the bag, which is what Pod listens for.
  const onPage = () => {
    if (bag) return;
    navigate("/brands/zara/bag");
  };

  return (
    <div className="screen">
      <main className="scr" aria-label={`${ZARA.name} in-app browser`} style={{ overflow: "hidden" }}>
        <div className="browser-chrome">
          <Link to="/brands" aria-label="Close and go back to Pod" className="icon-btn">
            <Close />
          </Link>
          <div className="browser-chrome__title">
            <span className="browser-chrome__name">{ZARA.name}</span>
            <span className="browser-chrome__url">
              <Lock />
              {bag ? ZARA.cartUrl : ZARA.productUrl}
            </span>
          </div>
          <button type="button" aria-label="More options" className="icon-btn">
            <More />
          </button>
        </div>
        <button
          type="button"
          className="browser-page"
          onClick={onPage}
          aria-label={bag ? "Zara bag page" : "Zara product page. Tap to add the sweater to your bag"}
          tabIndex={bag ? -1 : 0}
          style={bag ? { cursor: "default" } : undefined}
        >
          <span className="sample-item">
            <Art name="knit" size={150} />
            <strong>{ZARA.item.name}</strong>
            <span>
              {ZARA.item.color}, size {ZARA.item.size} · {usd(ZARA.item.price)}
            </span>
            <span className="sample-item__cta">{bag ? "In your bag" : "Add to bag"}</span>
            <span className="sample-item__note">Sample page, not the brand's real site</span>
          </span>
        </button>
      </main>

      <div className="pod-banner on-dark" role="status">
        <div className="pod-banner__row">
          <PodLogoOnDark width={30} height={32} />
          {bag ? (
            <div style={{ flex: 1 }}>
              <div className="pod-banner__title">
                Your {ZARA.name} bag: {ZARA.item.qty} item, {usd(ZARA.item.price)}
              </div>
              <div className="pod-banner__sub">{usd(left)} more from neighbors unlocks free shipping</div>
            </div>
          ) : (
            <>
              <div style={{ flex: 1 }}>
                <div className="pod-banner__title">{ZARA.offer}</div>
                <div className="pod-banner__sub">Shop as usual. Pod picks up your bag.</div>
              </div>
              <span style={{ fontSize: 13, color: "#BDBDBD" }}>Bag $0</span>
            </>
          )}
        </div>
        {bag && (
          <ButtonLink to="/brands/zara/review" variant="yellow" size="md" style={{ marginTop: 12 }}>
            Review my bag
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
