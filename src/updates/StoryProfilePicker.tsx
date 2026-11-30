"use client";

import { useState } from "react";
import type { StoryProfile } from "./policy";
import styles from "./updates.module.css";

export function StoryProfilePicker({ selected, onSelect }: {
  selected: StoryProfile | undefined;
  onSelect: (profile: StoryProfile | undefined) => void;
}) {
  const [name, setName] = useState("");
  const [results, setResults] = useState<StoryProfile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    setBusy(true);
    setError("");
    setResults(null);
    try {
      const response = await fetch(`/api/admin/articles?${new URLSearchParams({ studentName: name.trim() })}`);
      if (!response.ok) throw new Error("Student search failed. Try again.");
      const profiles: StoryProfile[] = await response.json();
      setResults(profiles);
    } catch {
      setError("Student search failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <fieldset disabled={busy}>
    <legend>Linked student profile</legend>
    {selected && <p>Selected: {selected.name} ({selected.status})</p>}
    <label>Search students by name<input type="search" value={name} maxLength={120} onChange={event => {
      setName(event.target.value);
      setResults(null);
      setError("");
    }} onKeyDown={event => {
      if (event.key === "Enter" && name.trim()) {
        event.preventDefault();
        void search();
      }
    }} /></label>
    <div className={styles.actions}>
      <button type="button" disabled={!name.trim()} onClick={search}>Search profiles</button>
      {selected && <button type="button" onClick={() => onSelect(undefined)}>Clear linked profile</button>}
    </div>
    <p role="status">{busy ? "Searching profiles…" : results?.length === 0 ? "No matching profiles." : ""}</p>
    {error && <p role="alert">{error}</p>}
    {Boolean(results?.length) && <ul>{results?.map(profile => <li key={profile.id} className={styles.actions}>
      <button type="button" onClick={() => {
        onSelect(profile);
        setResults(null);
        setName("");
      }}>{profile.name} ({profile.status})</button>
    </li>)}</ul>}
  </fieldset>;
}
