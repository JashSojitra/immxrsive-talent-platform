"use client";

import { useState } from "react";
import { availabilityLabels, availabilityStates, publicAvailabilityState, type AvailabilityState } from "./availability";

type ProfileState = {
  availabilityState: AvailabilityState;
  availabilityLastConfirmed: string | null;
  retired: boolean;
};

function useLifecycleAction(endpoint: string) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(command: Record<string, string>) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: { message?: string } };
        throw new Error(body.error?.message ?? "The portfolio could not be updated.");
      }
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The portfolio could not be updated.");
      setPending(false);
    }
  }
  return { pending, error, submit };
}

export function OwnerLifecycleControls({ profile, disabled, importedPublication }: {
  profile: ProfileState;
  disabled?: boolean;
  importedPublication?: "published" | "unpublished";
}) {
  const { pending, error, submit } = useLifecycleAction("/api/v1/student/profile/lifecycle");
  const [state, setState] = useState(profile.availabilityState);
  const [confirmRetirement, setConfirmRetirement] = useState(false);
  if (profile.retired) return <p>This portfolio has been retired. Staff can restore it as an unpublished draft.</p>;

  const publicState = publicAvailabilityState(profile.availabilityState, profile.availabilityLastConfirmed);
  return <fieldset disabled={disabled || pending}>
    <legend>Talent availability and retirement</legend>
    <p>{availabilityLabels[publicState]}{profile.availabilityState === "active-talent" && profile.availabilityLastConfirmed && ` · Last confirmed ${profile.availabilityLastConfirmed}`}</p>
    <label>
      Availability
      <select value={state} onChange={event => {
        const selected = availabilityStates.find(value => value === event.target.value);
        if (selected) setState(selected);
      }}>
        {availabilityStates.map(value => <option key={value} value={value}>{availabilityLabels[value]}</option>)}
      </select>
    </label>
    <button className="ui-button" type="button" disabled={state === profile.availabilityState}
      onClick={() => void submit({ action: "set-availability", state })}>Save availability</button>
    {state === "active-talent" && profile.availabilityState !== "active-talent" && (
      <p>Save this state, then confirm that you’re seeking opportunities.</p>
    )}
    {profile.availabilityState === "active-talent" && <button className="ui-button" type="button"
      onClick={() => void submit({ action: "reconfirm" })}>Reconfirm availability</button>}
    {importedPublication && <button className="ui-button" type="button"
      onClick={() => void submit({ action: importedPublication === "published" ? "unpublish-imported" : "publish-imported" })}>
      {importedPublication === "published" ? "Unpublish profile" : "Publish profile"}
    </button>}
    {confirmRetirement ? <>
      <p>Retiring hides your portfolio from discovery. Staff can restore it.</p>
      <button className="ui-button" type="button" onClick={() => void submit({ action: "retire" })}>Confirm retirement</button>
      <button className="ui-button" type="button" onClick={() => setConfirmRetirement(false)}>Cancel</button>
    </> : <button className="ui-button" type="button" onClick={() => setConfirmRetirement(true)}>Retire portfolio</button>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}

export function StaffLifecycleControl({ id, kind, retired }: { id: string; kind: "legacy" | "self-service"; retired: boolean }) {
  const { pending, error, submit } = useLifecycleAction("/api/admin/profiles/lifecycle");
  return <>
    <button className="ui-button" type="button" disabled={pending}
      onClick={() => void submit({ id, kind, action: retired ? "restore" : "retire" })}>
      {retired ? "Restore as unpublished" : "Retire portfolio"}
    </button>
    {error && <p role="alert">{error}</p>}
  </>;
}
