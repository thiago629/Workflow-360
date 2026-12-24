import { buttonClass } from "./primitives";

/** Filtro por persona mediante formulario GET (funciona sin JavaScript). */
export function PersonFilter({
  action,
  people,
  value,
  hidden = {},
  extra,
}: {
  action: string;
  people: { id: string; name: string; inactive?: boolean }[];
  value?: string;
  hidden?: Record<string, string>;
  extra?: React.ReactNode;
}) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className="min-w-56 flex-1 space-y-1.5 text-sm font-medium">
        Persona
        <select
          name="persona"
          defaultValue={value ?? ""}
          className="h-11 w-full rounded-[var(--radius-control)] border bg-surface px-3 text-sm focus:border-primary focus:outline-none focus:ring-4 focus:ring-ring"
        >
          <option value="">Todo el equipo</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.inactive ? " (desactivada)" : ""}
            </option>
          ))}
        </select>
      </label>
      {extra}
      <button type="submit" className={buttonClass("secondary")}>
        Ver
      </button>
    </form>
  );
}
