"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Field, FormMessage, SelectField, SubmitButton, TextAreaField } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/primitives";
import { idle } from "@/lib/action-result";
import type { FormState } from "@/lib/validation";
import {
  createCompany,
  createDepartment,
  deleteDepartment,
  sendAnnouncement,
  setCompanyStatus,
  updateCompany,
  updateEmployee,
} from "./actions";
import { TIMEZONES, TIMEZONE_LABELS } from "./constants";

type Option = { id: string; name: string };

function TimezoneSelect({ value, error }: { value?: string; error?: string }) {
  return (
    <SelectField label="Zona horaria" name="timezone" defaultValue={value ?? "Europe/Madrid"} error={error}>
      {TIMEZONES.map((tz) => (
        <option key={tz} value={tz}>
          {TIMEZONE_LABELS[tz]}
        </option>
      ))}
    </SelectField>
  );
}

export function CompanyForm({
  initial,
}: {
  initial: { name: string; legalName: string; taxId: string; timezone: string; openSessionHours: number; requireMfa: boolean };
}) {
  const [state, action] = useActionState<FormState, FormData>(updateCompany, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre comercial" name="name" required maxLength={160} defaultValue={v.name ?? initial.name} error={fe.name} />
        <Field label="Razón social (opcional)" name="legalName" maxLength={200} defaultValue={v.legalName ?? initial.legalName} error={fe.legalName} />
        <Field label="CIF/NIF (opcional)" name="taxId" maxLength={15} defaultValue={v.taxId ?? initial.taxId} error={fe.taxId} />
        <TimezoneSelect value={v.timezone ?? initial.timezone} error={fe.timezone} />
        <Field
          label="Avisar de jornadas abiertas tras (horas)"
          name="openSessionHours"
          type="number"
          min={4}
          max={24}
          required
          defaultValue={v.openSessionHours ?? String(initial.openSessionHours)}
          error={fe.openSessionHours}
          hint="Se avisa a la persona y a su responsable si olvida cerrar la jornada."
        />
      </div>
      <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
        <input
          type="checkbox"
          name="requireMfa"
          defaultChecked={v.requireMfa !== undefined ? v.requireMfa === "on" : initial.requireMfa}
          className="mt-0.5 size-4 accent-[var(--color-primary)]"
        />
        <span>
          <strong className="font-medium">Exigir doble factor a los administradores</strong>
          <span className="block text-muted">No podrán usar el panel hasta activarlo. Debes tenerlo activado tú primero.</span>
          {fe.requireMfa ? <span className="block font-medium text-danger">{fe.requireMfa}</span> : null}
        </span>
      </label>
      <SubmitButton pendingLabel="Guardando…">Guardar cambios</SubmitButton>
    </form>
  );
}

export function DepartmentForm({ managers }: { managers: Option[] }) {
  const [state, action] = useActionState<FormState, FormData>(createDepartment, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} key={state.at ?? "dep"} className="space-y-3">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Nuevo departamento" name="name" required maxLength={120} defaultValue={v.name} error={fe.name} placeholder="Obras, Oficina…" />
        <SelectField label="Responsable (opcional)" name="manager" defaultValue={v.manager ?? ""} error={fe.manager}>
          <option value="">Sin responsable</option>
          {managers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </SelectField>
        <SubmitButton pendingLabel="Creando…">Crear</SubmitButton>
      </div>
    </form>
  );
}

function ConfirmDelete({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass("danger", "sm")}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} {label}
    </button>
  );
}

export function DeleteDepartmentButton({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState(deleteDepartment, idle);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col items-end gap-1">
      {confirm ? (
        <form action={action} className="flex gap-2">
          <input type="hidden" name="id" value={id} />
          <button type="button" onClick={() => setConfirm(false)} className={buttonClass("ghost", "sm")}>
            Cancelar
          </button>
          <ConfirmDelete label="Borrar" />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setConfirm(true)}
          aria-label={`Borrar departamento ${name}`}
          className="grid size-9 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      )}
      {state.message && !state.ok ? <p className="max-w-64 text-right text-xs text-danger">{state.message}</p> : null}
    </div>
  );
}

export function EmployeeForm({
  initial,
  departments,
  managers,
}: {
  initial: { id: string; role: string; departmentId: string; managerId: string; jobTitle: string; status: string };
  departments: Option[];
  managers: Option[];
}) {
  const [state, action] = useActionState<FormState, FormData>(updateEmployee, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <input type="hidden" name="id" value={initial.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Rol" name="role" defaultValue={v.role ?? initial.role} error={fe.role}>
          <option value="worker">Trabajador</option>
          <option value="manager">Responsable</option>
          <option value="admin">Administrador</option>
        </SelectField>
        <SelectField label="Estado" name="status" defaultValue={v.status ?? initial.status} error={fe.status}>
          <option value="active">Activa</option>
          <option value="inactive">Desactivada (no puede entrar)</option>
        </SelectField>
        <SelectField label="Departamento" name="departmentId" defaultValue={v.departmentId ?? initial.departmentId} error={fe.departmentId}>
          <option value="">Sin departamento</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Responsable directo" name="managerId" defaultValue={v.managerId ?? initial.managerId} error={fe.managerId}>
          <option value="">Sin responsable</option>
          {managers
            .filter((m) => m.id !== initial.id)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </SelectField>
        <Field label="Puesto (opcional)" name="jobTitle" maxLength={120} defaultValue={v.jobTitle ?? initial.jobTitle} error={fe.jobTitle} className="sm:col-span-2" />
      </div>
      <p className="text-xs text-muted">Desactivar no borra nada: sus registros horarios se conservan.</p>
      <SubmitButton pendingLabel="Guardando…">Guardar cambios</SubmitButton>
    </form>
  );
}

export function AnnouncementForm({ isAdmin }: { isAdmin: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(sendAnnouncement, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} key={state.at ?? "ann"} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Título" name="title" required minLength={3} maxLength={160} defaultValue={v.title} error={fe.title} />
      <TextAreaField label="Mensaje (opcional)" name="body" rows={3} maxLength={2000} defaultValue={v.body} error={fe.body} />
      <SelectField label="Destinatarios" name="role" defaultValue={v.role ?? ""} error={fe.role}>
        <option value="">{isAdmin ? "Toda la empresa" : "Todo mi equipo"}</option>
        <option value="worker">Solo trabajadores</option>
        {isAdmin ? <option value="manager">Solo responsables</option> : null}
        {isAdmin ? <option value="admin">Solo administradores</option> : null}
      </SelectField>
      <SubmitButton pendingLabel="Enviando…">Enviar comunicado</SubmitButton>
    </form>
  );
}

export function NewCompanyForm({ organizations }: { organizations: Option[] }) {
  const [state, action] = useActionState<FormState, FormData>(createCompany, {});
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  const [org, setOrg] = useState(v.organizationId ?? "");
  return (
    <form action={action} key={state.at ?? "co"} className="space-y-4">
      <FormMessage ok={state.ok}>{state.message}</FormMessage>
      <Field label="Nombre de la empresa" name="name" required maxLength={160} defaultValue={v.name} error={fe.name} />
      <SelectField label="Organización" name="organizationId" value={org} onChange={(e) => setOrg(e.target.value)} error={fe.organizationId}>
        <option value="">Nueva organización</option>
        {organizations.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </SelectField>
      {org === "" ? (
        <Field
          label="Nombre de la organización (opcional)"
          name="organizationName"
          maxLength={160}
          defaultValue={v.organizationName}
          error={fe.organizationName}
          hint="Si lo dejas vacío se usa el nombre de la empresa."
        />
      ) : null}
      <TimezoneSelect value={v.timezone} error={fe.timezone} />
      <SubmitButton pendingLabel="Creando…">Crear empresa</SubmitButton>
    </form>
  );
}

export function CompanyStatusButton({ id, status, name }: { id: string; status: "active" | "inactive"; name: string }) {
  const [state, action] = useActionState(setCompanyStatus, idle);
  const [confirm, setConfirm] = useState(false);
  const next = status === "active" ? "inactive" : "active";
  return (
    <div className="flex flex-col items-end gap-1">
      {confirm || next === "active" ? (
        <form action={action} className="flex gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value={next} />
          {next === "inactive" ? (
            <button type="button" onClick={() => setConfirm(false)} className={buttonClass("ghost", "sm")}>
              Cancelar
            </button>
          ) : null}
          <SubmitButton variant={next === "inactive" ? "danger" : "secondary"} size="sm">
            {next === "inactive" ? `Desactivar ${name}` : "Activar"}
          </SubmitButton>
        </form>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className={buttonClass("ghost", "sm", "text-danger")}>
          Desactivar
        </button>
      )}
      {state.message ? <p className={`text-xs ${state.ok ? "text-success" : "text-danger"}`}>{state.message}</p> : null}
    </div>
  );
}
