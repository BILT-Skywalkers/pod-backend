import type { ReactNode } from "react";
import { AnimatedLogo } from "./PodLogo.tsx";
import { Button, Screen } from "./ui.tsx";

/** Right after paying: the logo draws itself, then the details come in. */
export function Success({
  title,
  name,
  amount,
  children,
  onDone,
  badge,
}: {
  title: string;
  name: string;
  amount: string;
  children: ReactNode;
  onDone: () => void;
  badge?: string;
}) {
  return (
    <Screen label={title} className="success">
      <div className="success__bg" aria-hidden="true" />
      <div className="success__logo">
        <AnimatedLogo />
      </div>
      <div className="success__content">
        <h1 className="success__title enter enter--1">{title}</h1>
        <div className="success__card enter enter--2">
          <div className="success__row">
            <span>{name}</span>
            <strong>{amount}</strong>
          </div>
          {children}
        </div>
        {badge && <p className="success__badge enter enter--3">{badge}</p>}
      </div>
      <Button variant="dark" className="success__done enter enter--3" onClick={onDone}>
        Done
      </Button>
    </Screen>
  );
}
