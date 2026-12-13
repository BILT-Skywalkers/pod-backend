/* 0a Sign in  ·  0b Hand off to bilt.com (same screen with the system alert) */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api.ts";
import { BiltHome } from "../components/Icon.tsx";
import { PodLogo } from "../components/PodLogo.tsx";
import { Screen } from "../components/ui.tsx";

export type Me = { mode: "mock" | "live"; signed_in: boolean; has_passcode: boolean; locked: boolean };

const ERRORS: Record<string, string> = {
  which_building:
    "More than one building has that name, and Bilt didn't say which is yours. Check that your lease in the Bilt app has the full address.",
  no_home: "We couldn't find a home on your Bilt account. Add your lease in the Bilt app, then try again.",
  cancelled: "Sign-in was cancelled.",
  busy: "Pod is very busy today. Please try again tomorrow.",
  expired: "That sign-in took too long or was opened twice. Please try again.",
  signed_out: "Please sign in to continue.",
  passcode_locked: "Too many wrong passcode tries. Sign in with Bilt to set a new one.",
  bilt_sign_in_failed: "Bilt sign-in didn't go through. Please try again.",
};

export function SignIn({ handoff = false }: { handoff?: boolean }) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [params] = useSearchParams();
  const problem = ERRORS[params.get("error") ?? ""] ?? (params.get("error") ? ERRORS.bilt_sign_in_failed : null);
  const [mode, setMode] = useState<"mock" | "live" | null>(null);
  useEffect(() => {
    api<Me>("/auth/me").then(
      (r) => {
        setMode(r.mode);
        // Returning member: the passcode is enough while their Bilt sign-in lasts.
        if (r.locked && !params.get("error")) navigate("/sign-in/unlock", { replace: true });
      },
      () => setMode(null),
    );
  }, [navigate, params]);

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
                  // A full page load, not a route change: the server sends the browser to bilt.com and back.
                  onClick={() => window.location.assign("/api/auth/bilt/start")}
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
        <h1 className="signin__headline">Add your part, we'll make it whole.</h1>
      </div>
      <div className="signin__lede">
        Join carts your neighbors already started and skip small order fees, delivery fees and brand minimums.
      </div>
      <div className="signin__footer">
        <Link to="/sign-in/bilt" className="btn btn--dark" tabIndex={handoff ? -1 : undefined}>
          <BiltHome />
          Sign in with Bilt
        </Link>
        {problem && (
          <div className="signin__fineprint" role="alert" style={{ color: "#B3261E", fontWeight: 600 }}>
            {problem}
          </div>
        )}
        <div className="signin__fineprint">
          Pod uses your Bilt account to confirm the building you live in. No new account, no new password.
          {mode === "mock" && " Demo: Bilt sign-in is off on this server, so you enter as a sample resident."}
        </div>
      </div>
    </Screen>
  );
}
