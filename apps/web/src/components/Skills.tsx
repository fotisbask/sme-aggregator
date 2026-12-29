type SkillsProps = { kind: "offer" | "need" | "match"; skills: string[]; label: string };

export function Skills({ kind, skills, label }: SkillsProps) {
  if (skills.length === 0) return null;
  return (
    <div className="skills">
      <span className="skills-label">{label}</span>
      <ul className="skill-list">
        {skills.map((skill) => (
          <li key={skill} className={`skill ${kind}`}>
            {skill}
          </li>
        ))}
      </ul>
    </div>
  );
}
