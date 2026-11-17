import nodemailer from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

// Com SMTP_HOST definido envia de verdade (ex.: Gmail com senha de app); sem ele, escreve no console (desenvolvimento).
const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: Number(process.env.SMTP_PORT ?? 587) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

/** "sent" quando saiu por SMTP; "logged" quando só foi escrito no console. */
export async function sendMail(mail: Mail): Promise<"sent" | "logged"> {
  if (!transport) {
    console.log(`[mail] para ${mail.to}: ${mail.subject}\n${mail.text}`);
    return "logged";
  }
  await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, ...mail });
  return "sent";
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

const layout = (body: string) =>
  `<div style="font-family:system-ui,sans-serif;max-width:32rem;line-height:1.5;color:#18181b">${body}</div>`;

export function magicLinkMail(to: string, url: string): Mail {
  return {
    to,
    subject: "Seu link de acesso à Gestão da Sociedade",
    text: `Para entrar, abra o link abaixo. Ele vale por 5 minutos e só pode ser usado uma vez.\n\n${url}\n\nSe você não pediu este acesso, ignore este e-mail.`,
    html: layout(
      `<p>Para entrar, clique no botão abaixo. O link vale por 5 minutos e só pode ser usado uma vez.</p>
       <p><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 16px;background:#1d4ed8;color:#fff;border-radius:6px;text-decoration:none">Entrar</a></p>
       <p style="color:#52525b;font-size:14px">Se você não pediu este acesso, ignore este e-mail.</p>`,
    ),
  };
}

export function boardInviteMail(to: string, organization: string, role: string, year: number): Mail {
  const loginUrl = `${process.env.WEB_URL ?? "http://localhost:5173"}/entrar`;
  return {
    to,
    subject: `Você foi incluído na diretoria ${year} de ${organization}`,
    text: `Você foi incluído como ${role} na diretoria ${year} de ${organization}.\n\nPara entrar, acesse ${loginUrl} e informe este e-mail. Você vai receber um link de acesso, sem precisar de senha.`,
    html: layout(
      `<p>Você foi incluído como <strong>${escapeHtml(role)}</strong> na diretoria ${year} de <strong>${escapeHtml(organization)}</strong>.</p>
       <p>Para entrar, acesse <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a> e informe este e-mail. Você vai receber um link de acesso, sem precisar de senha.</p>`,
    ),
  };
}
