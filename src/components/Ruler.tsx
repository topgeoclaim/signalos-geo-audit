interface Part {
  id: string;
  name: string;
  max: number;
  /** Points earned. Leave out to show the empty scale. */
  score?: number;
  note?: string;
}

/** One 100-point scale. Each segment is as wide as its share of the score. */
export function Ruler({ parts }: { parts: Part[] }) {
  return (
    <ol className="mt-6 grid gap-5 sm:flex sm:gap-1.5 print:flex print:gap-1.5">
      {parts.map(({ id, name, max, score, note }) => (
        <li key={id} className="min-w-0 basis-0" style={{ flexGrow: max }}>
          <div className="h-5 overflow-hidden bg-line/60" aria-hidden>
            {score !== undefined && <div className="ruler-fill h-full bg-pass" style={{ width: `${(score / max) * 100}%` }} />}
          </div>
          <p className="mt-2 text-lg font-bold">
            {score === undefined ? max : `${score} / ${max}`}
          </p>
          <p className="pr-2 text-sm leading-snug font-semibold">{name}</p>
          {note && <p className="mt-1 pr-3 text-sm leading-snug text-muted">{note}</p>}
        </li>
      ))}
    </ol>
  );
}
