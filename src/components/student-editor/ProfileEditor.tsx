"use client";
import { OwnerLifecycleControls } from "@/profile/LifecycleControls";

import { useEffect, useMemo, useState, type ComponentProps, type FormEvent } from "react";
import Link from "next/link";
import { SkillPicker } from "@/components/skills/SkillPicker";
import { structuredEntry, type BackgroundEntry } from "@/profile/background";

import type { ProfileEditorVocabulary } from "@/profile/service";
import { ResumeImporter } from "@/components/student-editor/ResumeImporter";

import styles from "./student-profile-editor.module.css";

export type ExternalLink = { label: string; url: string; type: "portfolio" | "other" };
export type EditorValues = {
  headline: string;
  biography: string;
  publicLocation: string;
  program: string;
  studentStatus: "current" | "alumni" | null;
  showAvailability: boolean;
  showProfessionalLinks: boolean;
  showPublicLocation: boolean;
  showEducation: boolean;
  showExperience: boolean;
  presentationPreset: "spatial" | "editorial" | "minimal";
  heroMedia: "default" | "aurora" | "contours" | "prism";
  sectionOrder: Array<"about" | "skills" | "background" | "links">;
  skillIds: string[];
  availability: Array<"internship" | "full-time" | "contract">;
  linkedinUrl: string;
  githubUrl: string;
  externalLinks: ExternalLink[];
  education: BackgroundEntry[];
  experience: BackgroundEntry[];
  revision: string | null;
};

type CustomizationValues = Pick<EditorValues,
  "presentationPreset" | "heroMedia" | "sectionOrder">;

type SerializableProfile = Omit<EditorValues, keyof CustomizationValues> & Partial<CustomizationValues> & {
  id: string;
  selectedSkills?: Array<{ id: string; name: string }>;
  publicationStatus: "published" | "unpublished";
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
};

type ProfileEditorProps = {
  initialProfile: SerializableProfile | null;
  lifecycle?: ComponentProps<typeof OwnerLifecycleControls>["profile"];
  vocabulary: ProfileEditorVocabulary;
  githubIdentity: { name: string; email: string };
};

type ApiError = {
  error?: {
    message?: string;
    details?: Array<{ field: string; message: string }>;
  };
};

const SECTION_LABELS = {
  about: "About",
  skills: "Skills",
  background: "Education and experience",
  links: "Professional links",
} as const;

const EMPTY_VALUES: EditorValues = {
  headline: "",
  biography: "",
  publicLocation: "",
  program: "",
  studentStatus: null,
  showAvailability: false,
  showProfessionalLinks: false,
  showPublicLocation: false,
  showEducation: false,
  showExperience: false,
  presentationPreset: "spatial",
  heroMedia: "default",
  sectionOrder: ["about", "skills", "background", "links"],
  skillIds: [],
  availability: [],
  linkedinUrl: "",
  githubUrl: "",
  externalLinks: [],
  education: [],
  experience: [],
  revision: null,
};

function toEditorValues(profile: SerializableProfile | null): EditorValues {
  if (!profile) return { ...EMPTY_VALUES };
  return {
    headline: profile.headline,
    biography: profile.biography,
    publicLocation: profile.publicLocation,
    program: profile.program ?? "",
    studentStatus: profile.studentStatus ?? null,
    showAvailability: profile.showAvailability ?? false,
    showProfessionalLinks: profile.showProfessionalLinks ?? false,
    showPublicLocation: profile.showPublicLocation ?? false,
    showEducation: profile.showEducation ?? false,
    showExperience: profile.showExperience ?? false,
    presentationPreset: profile.presentationPreset ?? "spatial",
    heroMedia: profile.heroMedia ?? "default",
    sectionOrder: [...(profile.sectionOrder ?? ["about", "skills", "background", "links"])],
    skillIds: [...profile.skillIds],
    availability: [...profile.availability],
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    externalLinks: profile.externalLinks.map((link) => ({ ...link })),
    education: [...(profile.education ?? [])],
    experience: [...(profile.experience ?? [])],
    revision: profile.updatedAt,
  };
}

export function ProfileEditor({
  initialProfile,
  vocabulary: initialVocabulary,
  lifecycle,
  githubIdentity,
}: ProfileEditorProps) {
  const [vocabulary, setVocabulary] = useState(initialVocabulary);
  const [profileId, setProfileId] = useState(initialProfile?.id ?? null);
  const [values, setValues] = useState<EditorValues>(() => toEditorValues(initialProfile));
  const [lastSavedValues, setLastSavedValues] = useState<EditorValues>(() =>
    toEditorValues(initialProfile));
  const [saving, setSaving] = useState(false);
  const [publicationStatus, setPublicationStatus] = useState<"published" | "unpublished">(
    initialProfile?.publicationStatus ?? "unpublished",
  );
  const [publishedAt, setPublishedAt] = useState(initialProfile?.publishedAt ?? null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"neutral" | "success" | "error">("neutral");
  const [errors, setErrors] = useState<Array<{ field: string; message: string }>>([]);
  const dirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(lastSavedValues),
    [lastSavedValues, values],
  );

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistValues(values);
  }

  async function persistValues(nextValues: EditorValues) {
    setSaving(true);
    setMessage("");
    setMessageTone("neutral");
    setErrors([]);
    try {
      const response = await fetch("/api/v1/student/profile/me", {
        method: profileId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextValues),
      });
      const body = await response.json() as ApiError & { profile?: SerializableProfile };
      if (!response.ok || !body.profile) {
        setErrors(body.error?.details ?? []);
        throw new Error(body.error?.message || "Your profile could not be saved.");
      }
      setVocabulary(v => ({ ...v, skills: [...new Map([...v.skills, ...(body.profile?.selectedSkills ?? [])].map(s => [s.id, s])).values()] }));
      const savedValues = toEditorValues(body.profile);
      setProfileId(body.profile.id);
      setPublicationStatus(body.profile.publicationStatus);
      setPublishedAt(body.profile.publishedAt);
      setValues(savedValues);
      setLastSavedValues(savedValues);
      setMessage(body.profile.publicationStatus === "published"
        ? "Published profile changes saved."
        : "Private draft saved.");
      setMessageTone("success");
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your profile could not be saved.");
      setMessageTone("error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function changePublication(action: "publish" | "unpublish") {
    if (!profileId || !values.revision || dirty) {
      setMessage("Save your current changes before previewing or changing publication.");
      setMessageTone("error");
      return;
    }
    const confirmed = window.confirm(action === "publish"
      ? "Publish this saved profile to the public talent directory now?"
      : "Unpublish this profile now? Its maintained private data will be preserved.");
    if (!confirmed) return;
    setSaving(true);
    setErrors([]);
    setMessage("");
    try {
      const response = await fetch("/api/v1/student/profile/publication", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, revision: values.revision }),
      });
      const body = await response.json() as ApiError & { profile?: SerializableProfile };
      if (!response.ok || !body.profile) {
        setErrors(body.error?.details ?? []);
        throw new Error(body.error?.message || "Publication could not be changed.");
      }
      setVocabulary(v => ({ ...v, skills: [...new Map([...v.skills, ...(body.profile?.selectedSkills ?? [])].map(s => [s.id, s])).values()] }));
      const savedValues = toEditorValues(body.profile);
      setValues(savedValues);
      setLastSavedValues(savedValues);
      setPublicationStatus(body.profile.publicationStatus);
      setPublishedAt(body.profile.publishedAt);
      setMessage(body.profile.publicationStatus === "published"
        ? "Profile published. It is now available in public discovery."
        : "Profile unpublished. Your maintained private data is preserved.");
      setMessageTone("success");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Publication could not be changed.");
      setMessageTone("error");
    } finally {
      setSaving(false);
    }
  }

  function toggleAvailability(
    value: "internship" | "full-time" | "contract",
    checked: boolean,
  ) {
    setValues((current) => ({
      ...current,
      availability: checked
        ? [...current.availability, value]
        : current.availability.filter((item) => item !== value),
    }));
  }

  function updateExternalLink(index: number, update: Partial<ExternalLink>) {
    setValues((current) => ({
      ...current,
      externalLinks: current.externalLinks.map((link, linkIndex) =>
        linkIndex === index ? { ...link, ...update } : link,
      ),
    }));
  }

  function moveSection(index: number, direction: -1 | 1) {
    const destination = index + direction;
    if (destination < 0 || destination >= values.sectionOrder.length) return;
    setValues((current) => {
      const sectionOrder = [...current.sectionOrder];
      [sectionOrder[index], sectionOrder[destination]] = [
        sectionOrder[destination], sectionOrder[index],
      ];
      return { ...current, sectionOrder };
    });
  }

  return (
    <form className={styles.editor} onSubmit={save} noValidate>
      <header className={styles.editorHeader}>
        <div>
          <p className="ui-eyebrow">Student profile workspace</p>
          <h1 className="ui-display">Shape your <em className="ui-display-accent">professional profile.</em></h1>
          <p>
            Maintain your private profile data, choose which optional fields may be public,
            and publish only when you are ready.
          </p>
        </div>
        <div className={styles.draftStatus}>
          <span className={styles.statusDot} aria-hidden="true" />
          <strong>{publicationStatus === "published" ? "Published profile" : "Private draft"}</strong>
          <small>{dirty ? "Unsaved changes" : profileId ? "All changes saved" : "Not created yet"}</small>
          {publishedAt ? <small>Last published {new Date(publishedAt).toLocaleString()}</small> : null}
        </div>
      </header>

      <ResumeImporter
        values={values}
        vocabulary={vocabulary}
        disabled={saving}
        onApply={persistValues}
      />

      <EditorSection index="01" title="Profile identity" description="The concise professional context at the top of your future profile.">
        <div className={styles.fieldGrid}>
          <Field label="Professional headline" field="headline" errors={errors} wide>
            <input
              id="headline" {...fieldErrorProps("headline", errors, "headline-hint")}
              maxLength={140}
              value={values.headline}
              onChange={(event) => setValues({ ...values, headline: event.target.value })}
            />
            <span id="headline-hint" className={styles.hint}>140 characters maximum</span>
          </Field>
          <Field label="Public location" field="publicLocation" errors={errors}>
            <input
              id="publicLocation" {...fieldErrorProps("publicLocation", errors)}
              maxLength={100}
              placeholder="Sault Ste. Marie, ON"
              value={values.publicLocation}
              onChange={(event) => setValues({ ...values, publicLocation: event.target.value })}
            />
          </Field>
          <Field label="Program" field="program" errors={errors}>
            <input
              id="program" {...fieldErrorProps("program", errors)}
              maxLength={140}
              placeholder="Computer Science"
              value={values.program}
              onChange={(event) => setValues({ ...values, program: event.target.value })}
            />
          </Field>
          <Field label="Student status" field="studentStatus" errors={errors}>
            <select id="studentStatus" {...fieldErrorProps("studentStatus", errors)} value={values.studentStatus ?? ""}
              onChange={(event) => setValues({
                ...values,
                studentStatus: event.target.value === "current" || event.target.value === "alumni"
                  ? event.target.value : null,
              })}>
              <option value="">Choose status</option>
              <option value="current">Current student</option>
              <option value="alumni">Alumni</option>
            </select>
          </Field>
          <div className={styles.identityCard}>
            <span>GitHub identity</span>
            <strong>{githubIdentity.name}</strong>
            <small>{githubIdentity.email}</small>
          </div>
        </div>
      </EditorSection>

      <EditorSection index="02" title="About" description="Introduce your interests, direction, and the kind of work you want to do.">
        <Field label="Biography" field="biography" errors={errors} wide>
          <textarea
            id="biography" {...fieldErrorProps("biography", errors, "biography-count")}
            rows={8}
            maxLength={4_000}
            value={values.biography}
            onChange={(event) => setValues({ ...values, biography: event.target.value })}
          />
          <span id="biography-count" className={styles.hint}>
            {values.biography.length.toLocaleString()} / 4,000 characters
          </span>
        </Field>
      </EditorSection>

      <EditorSection index="03" title="Education and experience" description="Maintain the grounded history employers may later review on your public profile.">
        <div className={styles.maintainedGrid}>
          <MaintainedEntries
            field="education"
            title="Education"
            values={values.education}
            errors={errors}
            onChange={(education) => setValues({ ...values, education })}
          />
          <MaintainedEntries
            field="experience"
            title="Experience"
            values={values.experience}
            errors={errors}
            onChange={(experience) => setValues({ ...values, experience })}
          />
        </div>
      </EditorSection>

      <EditorSection index="04" title="Capabilities" description="Search skills used by talent discovery or add your own.">
        <fieldset className={styles.choiceFieldset}>
          <legend>Skills vocabulary</legend>
          <SkillPicker {...fieldErrorProps("skillIds", errors)} options={vocabulary.skills} value={values.skillIds} customIds onChange={skillIds => setValues({ ...values, skillIds })} />
          <FieldError field="skillIds" errors={errors} />
        </fieldset>
      </EditorSection>

      <EditorSection index="05" title="Opportunities" description="Select every engagement type you are currently open to.">
        <fieldset className={styles.choiceFieldset}>
          <legend>Availability</legend>
          <div className={styles.availabilityGrid}>
            {vocabulary.availability.map((option) => (
              <label key={option.value} className={styles.choice}>
                <input
                  type="checkbox"
                  {...fieldErrorProps("availability", errors)} checked={values.availability.includes(option.value)}
                  onChange={(event) => toggleAvailability(option.value, event.target.checked)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          <FieldError field="availability" errors={errors} />
        </fieldset>
      </EditorSection>

      <EditorSection index="06" title="Professional presence" description="Add secure HTTPS links that support your work and identity.">
        <div className={styles.fieldGrid}>
          <Field label="LinkedIn URL (staff only)" field="linkedinUrl" errors={errors}>
            <input
              id="linkedinUrl" {...fieldErrorProps("linkedinUrl", errors)}
              type="url"
              placeholder="https://www.linkedin.com/in/…"
              value={values.linkedinUrl}
              onChange={(event) => setValues({ ...values, linkedinUrl: event.target.value })}
            />
          </Field>
          <Field label="GitHub profile URL" field="githubUrl" errors={errors}>
            <input
              id="githubUrl" {...fieldErrorProps("githubUrl", errors)}
              type="url"
              placeholder="https://github.com/…"
              value={values.githubUrl}
              onChange={(event) => setValues({ ...values, githubUrl: event.target.value })}
            />
          </Field>
        </div>
        <div className={styles.linksHeader}>
          <h3>Portfolio and external links</h3>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={values.externalLinks.length >= 5}
            onClick={() => setValues((current) => ({
              ...current,
              externalLinks: [...current.externalLinks, { label: "", url: "", type: "portfolio" }],
            }))}
          >
            Add link
          </button>
        </div>
        {values.externalLinks.map((link, index) => (
          <div className={styles.linkRow} key={`link-${index}`}>
            <label>
              <span>Label</span>
              <input
                {...fieldErrorProps(`externalLinks.${index}.label`, errors, undefined, "externalLinks")} value={link.label}
                maxLength={60}
                onChange={(event) => updateExternalLink(index, { label: event.target.value })}
              />
            </label>
            <label>
              <span>HTTPS URL</span>
              <input
                type="url"
                {...fieldErrorProps(`externalLinks.${index}.url`, errors, undefined, "externalLinks")} value={link.url}
                onChange={(event) => updateExternalLink(index, { url: event.target.value })}
              />
            </label>
            <button
              type="button"
              className={styles.removeButton}
              aria-label={`Remove ${link.label || `link ${index + 1}`}`}
              onClick={() => setValues((current) => ({
                ...current,
                externalLinks: current.externalLinks.filter((_, linkIndex) => linkIndex !== index),
              }))}
            >
              Remove
            </button>
          </div>
        ))}
        <FieldError field="externalLinks" errors={errors} />
      </EditorSection>

      <EditorSection index="07" title="Portfolio presentation" description="Choose a controlled visual system, hero treatment, and public section sequence.">
        <fieldset className={styles.customizationFieldset}>
          <legend>Presentation preset</legend>
          <div className={styles.presetGrid}>
            {([
              ["spatial", "Spatial", "Cinematic scale, layered geometry, and expressive composition."],
              ["editorial", "Editorial", "Refined typography, a publication-inspired grid, and generous rhythm."],
              ["minimal", "Minimal", "Restrained hierarchy, compact spacing, and direct readability."],
            ] as const).map(([value, title, detail]) => (
              <label className={styles.presetChoice} data-preset={value} key={value}>
                <input type="radio" name="presentationPreset" value={value}
                  {...fieldErrorProps("presentationPreset", errors)} checked={values.presentationPreset === value}
                  onChange={() => setValues({ ...values, presentationPreset: value })} />
                <span className={styles.presetPreview} aria-hidden="true"><i /><i /><i /></span>
                <strong>{title}</strong><small>{detail}</small>
                {values.presentationPreset === value ? <em>Selected preset</em> : null}
              </label>
            ))}
          </div>
          <FieldError field="presentationPreset" errors={errors} />
        </fieldset>

        <fieldset className={styles.customizationFieldset}>
          <legend>Hero media treatment</legend>
          <p className={styles.hint}>Safe built-in artwork requires no upload, external URL, or storage credential.</p>
          <div className={styles.mediaGrid}>
            {([
              ["default", "Signature field"], ["aurora", "Aurora veil"],
              ["contours", "Topographic contours"], ["prism", "Prismatic plane"],
            ] as const).map(([value, title]) => (
              <label className={styles.mediaChoice} data-media={value} key={value}>
                <input type="radio" name="heroMedia" value={value}
                  {...fieldErrorProps("heroMedia", errors)} checked={values.heroMedia === value}
                  onChange={() => setValues({ ...values, heroMedia: value })} />
                <span aria-hidden="true" />
                <strong>{title}</strong>
              </label>
            ))}
          </div>
          <FieldError field="heroMedia" errors={errors} />
        </fieldset>

        <fieldset className={styles.customizationFieldset}>
          <legend>Optional section order</legend>
          <p className={styles.hint}>Use the buttons to set the sequence used by saved preview and public profile.</p>
          <ol className={styles.sectionOrderList}>
            {values.sectionOrder.map((section, index) => (
              <li key={section}>
                <span><b>{index + 1}</b>{SECTION_LABELS[section]}</span>
                <div>
                  <button type="button" disabled={index === 0}
                    {...fieldErrorProps("sectionOrder", errors)} aria-label={`Move ${SECTION_LABELS[section]} up`}
                    onClick={() => moveSection(index, -1)}>Up</button>
                  <button type="button" disabled={index === values.sectionOrder.length - 1}
                    {...fieldErrorProps("sectionOrder", errors)} aria-label={`Move ${SECTION_LABELS[section]} down`}
                    onClick={() => moveSection(index, 1)}>Down</button>
                </div>
              </li>
            ))}
          </ol>
          <FieldError field="sectionOrder" errors={errors} />
        </fieldset>
      </EditorSection>

      <EditorSection index="08" title="Privacy controls" description="Optional fields remain private unless you explicitly include them in the public projection.">
        <fieldset className={styles.privacyFieldset}>
          <legend>Public field visibility</legend>
          <VisibilityChoice checked={values.showAvailability}
            onChange={(showAvailability) => setValues({ ...values, showAvailability })}
            title="Show availability types" detail="Allows availability to appear publicly and participate in directory availability filters." />
          <VisibilityChoice checked={values.showProfessionalLinks}
            onChange={(showProfessionalLinks) => setValues({ ...values, showProfessionalLinks })}
            title="Show professional links" detail="Shows your GitHub and portfolio links. Partners reach you through ImmXrsive. LinkedIn stays private to staff." />
          <VisibilityChoice checked={values.showPublicLocation}
            onChange={(showPublicLocation) => setValues({ ...values, showPublicLocation })}
            title="Show location" detail="Includes your maintained public location text." />
          <VisibilityChoice checked={values.showEducation}
            onChange={(showEducation) => setValues({ ...values, showEducation })}
            title="Show education" detail="Includes maintained education entries." />
          <VisibilityChoice checked={values.showExperience}
            onChange={(showExperience) => setValues({ ...values, showExperience })}
            title="Show experience" detail="Includes maintained experience entries." />
        </fieldset>
      </EditorSection>

      <EditorSection index="09" title="Preview and publication" description="Preview the saved public projection, then explicitly publish or unpublish it.">
        <div className={styles.publicationPanel}>
          <div>
            <span>Current state</span>
            <strong>{lifecycle?.retired ? "Retired" : publicationStatus === "published" ? "Public and discoverable" : "Private and undiscoverable"}</strong>
            <p>Saving, importing a resume, and previewing never publish automatically.</p>
          </div>
          <div className={styles.publicationActions}>
            {profileId && !dirty ? (
              <Link href="/student/profile/preview">Preview saved public profile</Link>
            ) : (
              <span aria-disabled="true">Save changes to enable preview</span>
            )}
            {publicationStatus === "published" ? (
              <button type="button" className={styles.unpublishButton}
                disabled={saving || dirty} onClick={() => changePublication("unpublish")}>Unpublish profile</button>
            ) : (
              <button type="button" className={styles.publishButton}
                disabled={saving || dirty || !profileId || lifecycle?.retired} onClick={() => changePublication("publish")}>Publish profile</button>
            )}
          </div>
        </div>
      </EditorSection>

      {profileId && <OwnerLifecycleControls
        profile={lifecycle ?? { availabilityState: "showcase-only", availabilityLastConfirmed: null, retired: false }}
        disabled={saving || dirty}
      />}

      <footer className={styles.saveBar}>
        <div
          aria-live="polite"
          role="status"
          className={messageTone === "success" ? styles.success : styles.feedback}
          data-tone={messageTone}
        >
          {message || (dirty
            ? "You have unsaved changes. Preview and publication use the last saved version."
            : publicationStatus === "published" ? "Your saved profile is public." : "Your draft is private.")}
        </div>
        <button type="submit" disabled={saving || !dirty}>
          {saving ? "Saving…" : profileId ? "Save changes" : "Create private draft"}
        </button>
      </footer>
    </form>
  );
}

function MaintainedEntries({
  field,
  title,
  values,
  errors,
  onChange,
}: {
  field: "education" | "experience";
  title: string;
  values: BackgroundEntry[];
  errors: Array<{ field: string; message: string }>;
  onChange: (values: BackgroundEntry[]) => void;
}) {
  return (
    <fieldset className={styles.entryFieldset}>
      <legend>{title}</legend>
      {values.map((value, index) => {
        const entry = structuredEntry(value);
        const update = (field: keyof typeof entry, text: string) => onChange(values.map((v, i) => i === index ? { ...entry, [field]: text } : v));
        return <div className={styles.entryRow} key={`${field}-${index}`}>
          <label htmlFor={`${field}-${index}`}>{title} entry {index + 1}</label>
          {([ ["title", "Title / role"], ["organisation", "Organisation"], ["location", "Location (optional)"], ["start", "Start month"], ["end", "End month"] ] as const).map(([key, label]) => <label key={key}>{label}<input type={key === "start" || key === "end" ? "month" : "text"} value={entry[key] === "Present" ? "" : entry[key]} disabled={key === "end" && entry.end === "Present"} maxLength={140} onChange={e => update(key, e.target.value)} /></label>)}
          <label><input type="checkbox" checked={entry.end === "Present"} onChange={e => update("end", e.target.checked ? "Present" : "")} />Present</label>
          <textarea id={`${field}-${index}`} {...fieldErrorProps(`${field}.${index}`, errors, undefined, field)} maxLength={4000} rows={4} value={entry.description} onChange={e => update("description", e.target.value)} />
          <small>Start a line with - or &bull; for a bullet.</small>
          <button type="button" onClick={() => onChange(values.filter((_, i) => i !== index))}>Remove</button>
        </div>;
      })}
      <button type="button" className={styles.secondaryButton} disabled={values.length >= (field === "education" ? 10 : 15)} onClick={() => onChange([...values, structuredEntry("")])}>
        Add {title.toLowerCase()}
      </button>
      <FieldError field={field} errors={errors} />
    </fieldset>
  );
}

function VisibilityChoice({
  checked,
  onChange,
  title,
  detail,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  detail: string;
}) {
  return (
    <label className={styles.visibilityChoice}>
      <input type="checkbox" checked={checked}
        onChange={(event) => onChange(event.target.checked)} />
      <span><strong>{title}</strong><small>{detail}</small></span>
    </label>
  );
}

function EditorSection({
  index,
  title,
  description,
  children,
}: {
  index: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.section} aria-labelledby={`section-${index}`}>
      <header>
        <span>{index}</span>
        <div>
          <h2 id={`section-${index}`}>{title}</h2>
          <p>{description}</p>
        </div>
      </header>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

function Field({
  label,
  field,
  errors,
  wide = false,
  children,
}: {
  label: string;
  field: string;
  errors: Array<{ field: string; message: string }>;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`${styles.field} ${wide ? styles.wideField : ""}`}>
      <label htmlFor={field}>{label}</label>
      {children}
      <FieldError field={field} errors={errors} />
    </div>
  );
}

type FieldIssue = { field: string; message: string };

function matchesIssue(issue: FieldIssue, field: string) {
  return issue.field === field || issue.field.startsWith(`${field}.`);
}

function fieldErrorProps(field: string, errors: FieldIssue[], hint?: string, group = field) {
  const invalid = errors.some(issue => matchesIssue(issue, field) || issue.field === group);
  return {
    "aria-invalid": invalid || undefined,
    "aria-describedby": [hint, invalid && `profile-error-${group}`].filter(Boolean).join(" ") || undefined,
  };
}

function FieldError({
  field,
  errors,
}: {
  field: string;
  errors: Array<{ field: string; message: string }>;
}) {
  const relevant = errors.filter(issue => matchesIssue(issue, field));
  if (!relevant.length) return null;
  return <div id={`profile-error-${field}`} role="alert">
    {relevant.map((error, index) => <span className={styles.fieldError} key={`${error.field}-${index}`}>{error.message}</span>)}
  </div>;
}
