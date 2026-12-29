import { type KeyboardEvent, useId, useState } from "react";

type SkillInputProps = {
  label: string;
  hint: string;
  kind: "offer" | "need";
  value: string[];
  suggestions: string[];
  onChange: (skills: string[]) => void;
};

export function SkillInput({ label, hint, kind, value, suggestions, onChange }: SkillInputProps) {
  const id = useId();
  const [draft, setDraft] = useState("");

  const add = () => {
    const skill = draft.trim().toLowerCase();
    if (skill && !value.includes(skill)) onChange([...value, skill]);
    setDraft("");
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== ",") return;
    event.preventDefault();
    add();
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-row">
        <input
          id={id}
          list={`${id}-list`}
          maxLength={100}
          value={draft}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="button secondary" onClick={add}>
          Προσθήκη
        </button>
      </div>
      <datalist id={`${id}-list`}>
        {suggestions.map((skill) => (
          <option key={skill} value={skill} />
        ))}
      </datalist>
      <p id={`${id}-hint`} className="hint">
        {hint}
      </p>
      {value.length > 0 && (
        <ul className="skill-list">
          {value.map((skill) => (
            <li key={skill} className={`skill ${kind}`}>
              {skill}
              <button
                type="button"
                aria-label={`Αφαίρεση ${skill}`}
                onClick={() => onChange(value.filter((item) => item !== skill))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
