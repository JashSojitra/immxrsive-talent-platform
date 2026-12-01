"use client";
import { useId, useState } from "react";
import { canonicalSkill, skillKey, validSkillName, STANDARD_SKILLS } from "@/skills/vocabulary";
import styles from "./skill-picker.module.css";
type Skill = { id: string; name: string };
export function SkillPicker({ options, value, onChange, label = "Skills", customIds = false, max = 20, "aria-invalid": ariaInvalid, "aria-describedby": errorId, "aria-errormessage": errorMessage }: { options?: Skill[]; value: string[]; onChange: (value: string[]) => void; label?: string; customIds?: boolean; max?: number; "aria-invalid"?: boolean; "aria-describedby"?: string; "aria-errormessage"?: string }) {
  const id = useId();
  const vocabulary = options ?? STANDARD_SKILLS.map(name => ({ id: name, name }));
  const [query, setQuery] = useState(""); const [open, setOpen] = useState(false); const [active, setActive] = useState(0);
  const nameOf = (item: string) => vocabulary.find(s => s.id === item)?.name ?? item.replace(/^custom:/, "");
  const selected = new Set(value.map(item => skillKey(nameOf(item))));
  const canonical = canonicalSkill(query);
  const exact = vocabulary.find(s => skillKey(s.name) === skillKey(canonical));
  const alreadySelected = exact && selected.has(skillKey(exact.name));
  const matches = alreadySelected ? [] : [...(exact ? [exact] : []), ...vocabulary.filter(s => s !== exact)].filter(s => !selected.has(skillKey(s.name)) && (!query || skillKey(s.name).includes(skillKey(query)) || s === exact)).slice(0, 12);
  const canAdd = !exact && matches.length === 0 && validSkillName(query) && !selected.has(skillKey(canonical));
  const choices = canAdd ? [{ id: customIds ? `custom:${canonical}` : canonical, name: canonical }] : matches;
  function add(skill: Skill) {
    if (value.length >= max || selected.has(skillKey(skill.name))) return;
    onChange([...value, skill.id]); setQuery(""); setActive(0); setOpen(false);
  }
  return <div className={styles.picker} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <label htmlFor={id}>{label}</label>
    <ul className={styles.chips} aria-label={`Selected ${label.toLowerCase()}`}>{value.map((item, index) => <li key={item}>{nameOf(item)}<button type="button" aria-label={`Remove ${nameOf(item)}`} onClick={() => onChange(value.filter((_, i) => i !== index))}>&times;</button></li>)}</ul>
    <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={open && value.length < max} aria-controls={`${id}-list`} aria-activedescendant={open && value.length < max && choices[active] ? `${id}-${active}` : undefined} aria-invalid={ariaInvalid} aria-errormessage={errorMessage} aria-describedby={errorId ? `${id}-help ${errorId}` : `${id}-help`} value={query} maxLength={40} placeholder="Type to search or add a skill" readOnly={value.length >= max} onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setActive(0); setOpen(true); }} onKeyDown={e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); const next = Math.max(0, Math.min(choices.length - 1, active + (e.key === "ArrowDown" ? 1 : -1))); setActive(next); document.getElementById(`${id}-${next}`)?.scrollIntoView?.({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); if (alreadySelected) { setQuery(""); setOpen(false); return; } const choice = choices[active]; if (choice) add(choice); }
      else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
      else if (e.key === "Backspace" && !query) onChange(value.slice(0, -1));
    }} />
    <p id={`${id}-help`} className={styles.help} aria-live="polite">{value.length} / {max} selected. Arrow keys to browse, Enter to select, Backspace to remove the last chip.{alreadySelected ? ` ${exact.name} is already selected.` : ""}{query && !choices.length && !exact ? " Use up to 40 letters, numbers or basic symbols." : ""}</p>
    <ul id={`${id}-list`} role="listbox" aria-label={`${label} suggestions`} className={styles.options} hidden={!open || value.length >= max}>{choices.map((skill, index) => <li id={`${id}-${index}`} key={skill.id} role="option" aria-selected={active === index} onMouseDown={e => e.preventDefault()} onClick={() => add(skill)}>{canAdd ? `Add '${skill.name}' as a custom skill` : skill.name}</li>)}</ul>
  </div>;
}
