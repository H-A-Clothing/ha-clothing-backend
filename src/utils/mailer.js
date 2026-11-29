import nodemailer from 'nodemailer';
import '../config/env.js'; // makes sure .env is loaded

let transporter = null;

function getTransporter() {
  if (!process.env.SMTP_HOST) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }
  return transporter;
}

const FROM = () => process.env.MAIL_FROM || 'H&A Clothing <no-reply@example.com>';
const frontendUrl = () =>
  (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

// Generic sender. Other members (e.g. Member 6's notifications) can reuse this.
export async function sendMail({ to, subject, text, html }) {
  const transport = getTransporter();
  if (!transport) {
    // No SMTP configured (local development): show the message in the server log.
    console.log(`[mail not configured] To: ${to}\nSubject: ${subject}\n${text}`);
    return;
  }
  await transport.sendMail({ from: FROM(), to, subject, text, html });
}

export async function sendPasswordResetEmail({ to, firstName, token }) {
  const link = `${frontendUrl()}/reset-password?token=${token}`;
  const name = escapeHtml(firstName || 'there');

  const text = [
    `Hi ${firstName || 'there'},`,
    '',
    'We received a request to reset the password for your H&A Clothing account.',
    'Use the link below to choose a new password. It expires in 1 hour.',
    '',
    link,
    '',
    'If you did not ask for this, you can safely ignore this email.',
    '',
    'H&A Clothing',
  ].join('\n');

  const html = `
  <div style="background:#f0ecfb;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#17171c;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e3ddf3;padding:36px 32px;">
      <p style="margin:0 0 4px;font-family:Georgia,'Times New Roman',serif;font-size:26px;letter-spacing:1px;">H&amp;A</p>
      <p style="margin:0 0 24px;font-size:11px;letter-spacing:4px;color:#6c6a78;">CLOTHING</p>
      <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:26px;">Reset your password</h1>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hi ${name},</p>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;">
        We received a request to reset the password for your H&amp;A Clothing account.
        This link expires in 1 hour.
      </p>
      <p style="margin:0 0 24px;">
        <a href="${link}" style="display:inline-block;background:#17171c;color:#ffffff;text-decoration:none;
           padding:14px 28px;font-size:12px;letter-spacing:2px;">RESET PASSWORD</a>
      </p>
      <p style="margin:0 0 6px;font-size:12px;color:#6c6a78;">Or paste this link into your browser:</p>
      <p style="margin:0 0 24px;font-size:12px;word-break:break-all;"><a href="${link}" style="color:#7d63c9;">${link}</a></p>
      <p style="margin:0;font-size:12px;color:#6c6a78;">If you did not ask for this, you can safely ignore this email.</p>
    </div>
  </div>`;

  await sendMail({
    to,
    subject: 'Reset your H&A Clothing password',
    text,
    html,
  });
}
