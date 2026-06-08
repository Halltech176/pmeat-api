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

async function postJson(
  provider: 'zepto',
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

async function sendWithZepto(payload: EmailPayload): Promise<void> {
  await postJson(
    'zepto',
    'https://api.zeptomail.com/v1.1/email',
    { Authorization: `Zoho-enczapikey ${emailConfig.zepto.apiKey ?? ''}` },
    {
      from: { address: emailConfig.from },
      to: [{ email_address: { address: payload.to } }],
      subject: payload.subject,
      htmlbody: payload.html,
    },
  );
}

async function dispatchEmail(payload: EmailPayload): Promise<void> {
  switch (emailConfig.provider) {
    case 'mailtrap':
      await sendWithSmtp(payload);
      return;

    case 'zepto':
      await sendWithZepto(payload);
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
