/* 9 Your Zara bag  ·  10 Pushed to the building */
import { useNavigate } from "react-router-dom";
import { Check } from "../components/Icon.tsx";
import {
  ActionStack,
  BackLink,
  Button,
  ButtonLink,
  KeyValueRow,
  ProgressBar,
  Screen,
  Step,
  TopBar,
} from "../components/ui.tsx";
import { ZARA, zaraQuote } from "../lib/data.ts";
import { usd } from "../lib/format.ts";
import { Art } from "../components/Art.tsx";

function BagItem() {
  const item = ZARA.item;
  return (
    <div className="bag-item">
      <div className="art-tile" style={{ width: 64, height: 80, borderRadius: 8, background: "#F8E6E3" }}>
        <Art name="knit" size={46} />
      </div>
      <div className="bag-item__body">
        <span style={{ fontSize: 15, fontWeight: 500 }}>{item.name}</span>
        <span className="sub">
          {item.color}, size {item.size}, qty {item.qty}
        </span>
      </div>
      <span style={{ fontSize: 15, fontWeight: 600 }}>{usd(item.price * item.qty)}</span>
    </div>
  );
}

export function BrandBagReview() {
  const navigate = useNavigate();
  const { bag, left, pct } = zaraQuote();

  return (
    <Screen label={`Your ${ZARA.name} bag`} className="scr--pad">
      <TopBar back="/brands/zara/bag" backLabel={`Back to ${ZARA.domain}`} title={`Your ${ZARA.name} bag`} />
      <div className="sub" style={{ marginTop: 4 }}>
        Picked up from {ZARA.domain} just now
      </div>
      <BagItem />
      <div className="totals" style={{ marginTop: 14 }}>
        <KeyValueRow label="Bag" value={usd(bag)} />
        <KeyValueRow muted label="Shipping on your own" value={usd(ZARA.shippingAlone)} />
      </div>
      <div className="offer-box">
        <div className="offer-box__head">
          <span style={{ fontSize: 15, fontWeight: 600 }}>{ZARA.offer}</span>
          <span className="sub">{ZARA.domain}</span>
        </div>
        <ProgressBar percent={pct} height={6} color="#FFD60A" label="Progress to free shipping" />
        <div style={{ fontSize: 14, lineHeight: 1.45, color: "#6B6B6B" }}>
          Your bag gets it to {usd(bag)}. Push it to your building and neighbors add the other{" "}
          <strong style={{ color: "#111111" }}>{usd(left)}</strong>. Nobody pays shipping.
        </div>
      </div>
      <div className="kv" style={{ marginTop: 14, fontSize: 14 }}>
        <span className="muted">Building cart closes</span>
        <span style={{ fontWeight: 600 }}>{ZARA.closes}</span>
      </div>
      <ActionStack>
        <Button
          variant="yellow"
          onClick={() => {
            navigate("/brands/zara/pushed");
          }}
        >
          Push to my building
        </Button>
        <ButtonLink to="/brands/zara/bag" variant="outline">
          Check out alone on {ZARA.domain}
        </ButtonLink>
      </ActionStack>
    </Screen>
  );
}

export function BrandBagPushed() {
  const { bag, left, pct } = zaraQuote();

  return (
    <Screen label="Pushed to your building" className="scr--pad">
      <div className="topbar">
        <BackLink to="/brands/zara/review" label="Back to bag" />
        <span />
      </div>
      <div className="pushed__status">
        <span className="pushed__check">
          <Check size={16} color="#FFFFFF" strokeWidth={3} />
        </span>
        <span style={{ fontSize: 15, fontWeight: 600 }}>Pushed to your building</span>
      </div>
      <h1 className="t1" style={{ marginTop: 14 }}>
        {usd(left)} to free shipping
      </h1>
      <div className="sub" style={{ marginTop: 6, fontSize: 14 }}>
        {ZARA.name} building cart, {ZARA.closesSentence}. Preview: no order or card hold was placed.
      </div>
      <ProgressBar percent={pct} height={8} style={{ marginTop: 16 }} label="Progress to free shipping" />
      <div className="sub kv" style={{ marginTop: 8 }}>
        <span>{usd(bag)} in the cart</span>
        <span>{usd(ZARA.goal)} goal</span>
      </div>
      <h2 className="section-label" style={{ margin: "18px 0 0" }}>
        Your item
      </h2>
      <BagItem />
      <h2 className="section-label" style={{ margin: "18px 0 0" }}>
        What happens next
      </h2>
      <div className="steps">
        <Step n={1}>Neighbors see the {ZARA.name} cart and how much is left. They never see your item.</Step>
        <Step n={2}>
          When it passes {usd(ZARA.goal).replace(".00", "")}, Pod places one order on {ZARA.domain} and you pay{" "}
          {usd(bag)}.
        </Step>
        <Step n={3}>
          If it doesn't reach {usd(ZARA.goal).replace(".00", "")} by 9 PM tomorrow, your hold is released.
        </Step>
      </div>
      <ActionStack>
        <ButtonLink to="/brands" variant="dark">
          Done
        </ButtonLink>
      </ActionStack>
    </Screen>
  );
}
