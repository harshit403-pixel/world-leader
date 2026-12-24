import Flag from "./Flag";
import { initials, photoOf, type Leader } from "@/lib/leaders";

/** The leader's photo if there is one in public/leaders, otherwise flag and initials. */
export default function Portrait({ l, className = "", text = "text-4xl" }: { l: Leader; className?: string; text?: string }) {
  const photo = photoOf(l.code);
  return (
    <div className={`relative overflow-hidden bg-white ${className}`}>
      {photo ? <img src={photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : <Flag code={l.code} className="absolute inset-0 size-full" />}
      {!photo && (
        <span
          aria-hidden
          className={`absolute inset-0 grid place-items-center font-display text-white ${text}`}
          style={{ WebkitTextStroke: "0.2em var(--color-ink)", paintOrder: "stroke fill" }}
        >
          {initials(l.leader)}
        </span>
      )}
    </div>
  );
}
