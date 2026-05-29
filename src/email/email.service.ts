import nodemailer, { Transporter } from 'nodemailer';
import { logger } from '../common/logging/logger';
import { ExternalServiceError } from '../common/errors/http.errors';
import { emailConfig } from '../config';
import { EmailJobData } from '../jobs/job.types';
import { RenderedEmail, renderEmailTemplate } from './email.templates';

interface EmailPayload {
  to: string;
  subject: string;
  html: string;
}

let smtpTransporter: Transporter | undefined;
let gmailTransporter: Transporter | undefined;

function getSmtpTransporter(): Transporter {
  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      host: emailConfig.smtp.host,
      port: emailConfig.smtp.port,
      secure: emailConfig.smtp.port === 465,
      auth: {
        user: emailConfig.smtp.user,
        pass: emailConfig.smtp.pass,
      },
    });
  }

  return smtpTransporter;
}

function getGmailTransporter(): Transporter {
  if (!gmailTransporter) {
    gmailTransporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: emailConfig.gmail.user,
        pass: emailConfig.gmail.appPassword,
      },
    });
  }

  return gmailTransporter;
}

function payloadFrom(data: EmailJobData, rendered: RenderedEmail): EmailPayload {
  return {
    to: data.to,
    subject: rendered.subject,
    html: rendered.html,
  };
}

async function sendWithSmtp(payload: EmailPayload): Promise<void> {
  await getSmtpTransporter().sendMail({
    from: emailConfig.from,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
  });
}

async function sendWithGmail(payload: EmailPayload): Promise<void> {
  await getGmailTransporter().sendMail({
    from: emailConfig.from,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
  });
}

async function postJson(
  provider: 'resend' | 'brevo',
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<void> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw ExternalServiceError(provider, {
      status: response.status,
      statusText: response.statusText,
      details,
    });
  }
}

async function sendWithResend(payload: EmailPayload): Promise<void> {
  await postJson(
    'resend',
    'https://api.resend.com/emails',
    { Authorization: `Bearer ${emailConfig.resend.apiKey}` },
    {
      from: emailConfig.from,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
    },
  );
}

async function sendWithBrevo(payload: EmailPayload): Promise<void> {
  await postJson(
    'brevo',
    'https://api.brevo.com/v3/smtp/email',
    { 'api-key': emailConfig.brevo.apiKey ?? '' },
    {
      sender: { email: emailConfig.from },
      to: [{ email: payload.to }],
      subject: payload.subject,
      htmlContent: payload.html,
    },
  );
}

async function dispatchEmail(payload: EmailPayload): Promise<void> {
  switch (emailConfig.provider) {
    case 'smtp':
      await sendWithSmtp(payload);
      return;

    case 'gmail':
      await sendWithGmail(payload);
      return;

    case 'resend':
      await sendWithResend(payload);
      return;

    case 'brevo':
      await sendWithBrevo(payload);
      return;

    case 'mock':
      logger.info({ to: payload.to, subject: payload.subject }, 'Mock email accepted');
      return;
  }
}

export const EmailService = {
  async send(data: EmailJobData): Promise<void> {
    const rendered = renderEmailTemplate(data);
    const payload = payloadFrom(data, rendered);
    await dispatchEmail(payload);

    logger.info(
      {
        to: data.to,
        type: data.type,
        subject: payload.subject,
        provider: emailConfig.provider,
      },
      'Email accepted by configured transport',
    );
  },
};
