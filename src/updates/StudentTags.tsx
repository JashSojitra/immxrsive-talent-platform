/* eslint-disable @next/next/no-img-element -- Uploaded WebP images need no optimizer. */
"use client";
import { useState } from "react";
import type { TaggedStudentInput } from "./policy";
import { MediaUpload } from "./MediaUpload";
import styles from "./updates.module.css";
type Person = { id: string; name: string; role: string; mediaId: string | null };
export function StudentLookup({ onProfile, onPerson }: { onProfile?: (profile: { id: string; name: string }) => void; onPerson: (person: Person) => void }) {
  const [query, setQuery] = useState(""); const [profiles, setProfiles] = useState<Array<{ id: string; name: string; headline?: string; program?: string }>>([]); const [people, setPeople] = useState<Person[]>([]); const [error, setError] = useState("");
  async function find(person: boolean) {
    setError(""); try { const r = await fetch(person ? "/api/admin/people" : `/api/admin/profiles?q=${encodeURIComponent(query)}`); const data = await r.json(); if (!r.ok) throw new Error(data.error?.message ?? "Search failed."); if (person) setPeople(data.filter((p: Person) => p.name.toLowerCase().includes(query.toLowerCase()))); else setProfiles(data); } catch (e) { setError((e as Error).message); }
  }
  return <div><label>Find students<input value={query} onChange={e => setQuery(e.target.value)} /></label>{onProfile && <button type="button" onClick={() => find(false)}>Find linked profiles</button>}<button type="button" onClick={() => find(true)}>Find featured people</button><p role="status">{error}</p>{profiles.map(p => <button key={p.id} data-profile-id={p.id} type="button" onClick={() => onProfile?.(p)}>Tag {p.name}{p.headline && <small> / {p.headline}</small>}{p.program && <small> / {p.program}</small>}</button>)}{people.map(p => <button key={p.id} data-person-id={p.id} type="button" onClick={() => onPerson(p)}>Use featured person {p.name}{p.role && <small> / {p.role}</small>}</button>)}</div>;
}
export function StudentTags({ value, onChange }: { value: TaggedStudentInput[]; onChange: (tags: TaggedStudentInput[]) => void }) {
  const add = (tag: TaggedStudentInput) => { if (value.length < 20) onChange([...value, tag]); };
  function patch(index: number, update: Partial<Exclude<TaggedStudentInput, { profileId: string }>>) { onChange(value.map((tag, i) => i === index && !("profileId" in tag) ? { ...tag, ...update } : tag)); }
  return <fieldset><legend>Tagged students (optional)</legend><StudentLookup onProfile={p => { if (!value.some(t => "profileId" in t && t.profileId === p.id)) add({ profileId: p.id, name: p.name }); }} onPerson={p => { if (!value.some(t => !("profileId" in t) && t.featuredPersonId === p.id)) add({ featuredPersonId: p.id, name: p.name, role: p.role, mediaId: p.mediaId, consentSource: "" }); }} />
    {value.map((tag, i) => <div className={styles.preview} key={i}>{"profileId" in tag ? <p>{tag.name || tag.profileId}</p> : <><label>Tagged student name<input value={tag.name} maxLength={120} onChange={e => patch(i, { name: e.target.value })} /></label><label>Tagged student role<input value={tag.role} maxLength={140} onChange={e => patch(i, { role: e.target.value })} /></label><label>Private tagged student email<input type="email" value={tag.email ?? ""} onChange={e => patch(i, { email: e.target.value || undefined })} /><small>Private matching only; never displayed publicly.</small></label>{tag.mediaId && <img className={styles.avatar} src={`/media/${tag.mediaId}`} alt="Tagged student photo" />}<MediaUpload kind="featured_person" onUpload={mediaId => patch(i, { mediaId })} /></>}<button type="button" onClick={() => onChange(value.filter((_, n) => n !== i))}>Remove tagged student {i + 1}</button></div>)}
    <button type="button" disabled={value.length >= 20} onClick={() => add({ featuredPersonId: null, name: "", role: "", mediaId: null, consentSource: "" })}>Tag a student not on the platform</button>
  </fieldset>;
}
