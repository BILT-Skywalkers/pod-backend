/* 0a Sign in  ·  0b Hand off to bilt.com (same screen with the system alert) */
import { useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BiltHome } from "../components/Icon.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Screen } from "../components/ui.tsx";

export function SignIn({ handoff = false }: { handoff?: boolean }) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!handoff) return;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") navigate("/sign-in", { replace: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handoff, navigate]);

  return (
    <Screen
      label="Sign in"
      className="signin"
      overlay={
        handoff && (
          <div className="scrim">
            <div
              ref={dialogRef}
              tabIndex={-1}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="bilt-title"
              aria-describedby="bilt-msg"
              className="ios-alert"
            >
              <div className="ios-alert__body">
                <span id="bilt-title" className="ios-alert__title">
                  “Pod” Wants to Use “bilt.com” to Sign In
                </span>
                <span id="bilt-msg" className="ios-alert__msg">
                  This allows the app and website to share information about you.
                </span>
              </div>
              <div className="ios-alert__actions">
                <button
                  type="button"
                  className="ios-alert__action"
                  onClick={() => navigate("/sign-in", { replace: true })}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ios-alert__action ios-alert__action--primary"
                  onClick={() => navigate("/sign-in/finding")}
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        )
      }
    >
      <div className="signin__hero" aria-hidden={handoff || undefined}>
        <PodLogo width={150} height={158} strokeWidth={16} />
        <h1 className="signin__headline">Order with your whole building.</h1>
      </div>
      <div className="signin__lede">
        Join carts your neighbors already started and skip small order fees, delivery fees and brand minimums.
      </div>
      <div className="signin__footer">
        <Link to="/sign-in/bilt" className="btn btn--dark" tabIndex={handoff ? -1 : undefined}>
          <BiltHome />
          Sign in with Bilt
        </Link>
        <div className="signin__fineprint">
          Pod uses your Bilt account to confirm the building you live in. No new account, no new password. Demo: Bilt
          sign-in isn't connected yet, so you enter as a sample resident.
        </div>
      </div>
    </Screen>
  );
}
