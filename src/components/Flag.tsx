import sprite from "@/data/flag-sprite.json";

export default function Flag({ code, className = "" }: { code: string; className?: string }) {
  const viewBox = (sprite.boxes as Record<string, string>)[code];
  return (
    <svg aria-hidden="true" focusable="false" viewBox={viewBox} preserveAspectRatio="xMidYMid slice" className={`overflow-hidden ${className}`}>
      <use href={`${sprite.url}#flag-${code}`} width="100%" height="100%" />
    </svg>
  );
}
