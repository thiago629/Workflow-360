import "server-only";
import nodemailer from "nodemailer";

/**
 * Envío de correo transaccional por SMTP.
 * Local: Mailpit de Supabase (127.0.0.1:54325, visible en http://127.0.0.1:54324).
 * Producción: cualquier proveedor SMTP (Resend, Brevo, SES…).
 * Sin SMTP configurado no se simula el envío: se informa de ello.
 */
export function isMailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function transport() {
  const port = Number(process.env.SMTP_PORT ?? 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendInvitationEmail(input: {
  to: string;
  companyName: string;
  inviterName: string;
  roleLabel: string;
  link: string;
  expiresAt: Date;
}): Promise<void> {
  const expires = input.expiresAt.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Madrid",
  });
  const company = escapeHtml(input.companyName);
  const inviter = escapeHtml(input.inviterName);
  const role = escapeHtml(input.roleLabel);

  await transport().sendMail({
    from: process.env.SMTP_FROM,
    to: input.to,
    subject: `${input.companyName} te invita a WORKFLOW 360`,
    text:
      `${input.inviterName} te ha invitado a unirte a ${input.companyName} en WORKFLOW 360 como ${input.roleLabel}.\n\n` +
      `Crea tu cuenta aquí: ${input.link}\n\nLa invitación caduca el ${expires}. Si no esperabas este correo, ignóralo.`,
    html: `<!doctype html><html lang="es"><body style="margin:0;background:#F4F6FA;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
    <table role="presentation" width="100%" style="max-width:520px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden">
      <tr><td style="background:#101C32;padding:24px 28px;color:#FFFFFF;font-weight:700;letter-spacing:.08em;font-size:15px">WORKFLOW <span style="color:#60A5FA">360</span></td></tr>
      <tr><td style="padding:28px">
        <h1 style="margin:0 0 12px;font-size:20px">Te damos la bienvenida a ${company}</h1>
        <p style="margin:0 0 20px;line-height:1.6;color:#334155">${inviter} te ha invitado a unirte como <strong>${role}</strong>. Desde WORKFLOW 360 podrás registrar tu jornada, organizar tu agenda y recibir recordatorios.</p>
        <a href="${escapeHtml(input.link)}" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:12px">Crear mi cuenta</a>
        <p style="margin:24px 0 0;font-size:13px;color:#64748B;line-height:1.6">La invitación caduca el ${expires}. Si no esperabas este correo, puedes ignorarlo.</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`,
  });
}
