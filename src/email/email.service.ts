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
  text: string;
  attachments?: EmailJobData['attachments'];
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
    text: rendered.text,
    attachments: data.attachments,
  };
}

async function sendWithSmtp(payload: EmailPayload): Promise<void> {
  logger.info(
    {
      event: 'email_smtp_send_started',
      provider: emailConfig.provider,
      host: emailConfig.smtp.host,
      port: emailConfig.smtp.port,
      to: payload.to,
      subject: payload.subject,
    },
    'Sending email through SMTP provider',
  );
  await getSmtpTransporter().sendMail({
    from: emailConfig.fromName
      ? { name: emailConfig.fromName, address: emailConfig.from }
      : emailConfig.from,
    replyTo: emailConfig.replyTo,
    to: payload.to,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
    attachments: payload.attachments?.map((attachment) => ({
      filename: attachment.filename,
      contentType: attachment.contentType,
      content: Buffer.from(attachment.contentBase64, 'base64'),
    })),
  });
  logger.info(
    {
      event: 'email_smtp_send_completed',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'SMTP provider accepted email',
  );
}

async function postJson(
  provider: 'zepto' | 'resend' | 'sendbyte',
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

function formattedFrom(): string {
  return emailConfig.fromName ? `${emailConfig.fromName} <${emailConfig.from}>` : emailConfig.from;
}

function formattedSendByteFrom(): string {
  const from = emailConfig.sendbyte.from ?? emailConfig.from;
  return emailConfig.fromName ? `${emailConfig.fromName} <${from}>` : from;
}

async function sendWithZepto(payload: EmailPayload): Promise<void> {
  logger.info(
    {
      event: 'email_zepto_send_started',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'Sending email through Zepto',
  );
  await postJson(
    'zepto',
    'https://api.zeptomail.com/v1.1/email',
    { Authorization: `Zoho-enczapikey ${emailConfig.zepto.apiKey ?? ''}` },
    {
      from: emailConfig.fromName
        ? { address: emailConfig.from, name: emailConfig.fromName }
        : { address: emailConfig.from },
      reply_to: emailConfig.replyTo
        ? [
            {
              address: emailConfig.replyTo,
            },
          ]
        : undefined,
      to: [{ email_address: { address: payload.to } }],
      subject: payload.subject,
      htmlbody: payload.html,
      textbody: payload.text,
      attachments: payload.attachments?.map((attachment) => ({
        name: attachment.filename,
        mime_type: attachment.contentType,
        content: attachment.contentBase64,
      })),
    },
  );
  logger.info(
    {
      event: 'email_zepto_send_completed',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'Zepto accepted email',
  );
}

async function sendWithResend(payload: EmailPayload): Promise<void> {
  logger.info(
    {
      event: 'email_resend_send_started',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'Sending email through Resend',
  );
  await postJson(
    'resend',
    'https://api.resend.com/emails',
    { Authorization: `Bearer ${emailConfig.resend.apiKey ?? ''}` },
    {
      from: formattedFrom(),
      reply_to: emailConfig.replyTo,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      attachments: payload.attachments?.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.contentBase64,
      })),
    },
  );
  logger.info(
    {
      event: 'email_resend_send_completed',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'Resend accepted email',
  );
}

async function sendWithSendByte(payload: EmailPayload): Promise<void> {
  logger.info(
    {
      event: 'email_sendbyte_send_started',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'Sending email through SendByte',
  );
  await postJson(
    'sendbyte',
    'https://api.sendbyte.africa/v1/emails',
    { Authorization: `Bearer ${emailConfig.sendbyte.apiKey ?? ''}` },
    {
      from: formattedSendByteFrom(),
      reply_to: emailConfig.replyTo,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      attachments: payload.attachments?.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.contentBase64,
        content_type: attachment.contentType,
      })),
    },
  );
  logger.info(
    {
      event: 'email_sendbyte_send_completed',
      provider: emailConfig.provider,
      to: payload.to,
      subject: payload.subject,
    },
    'SendByte accepted email',
  );
}

async function dispatchEmail(payload: EmailPayload): Promise<void> {
  switch (emailConfig.provider) {
    case 'mailtrap':
    case 'gmail':
      await sendWithSmtp(payload);
      return;

    case 'zepto':
      await sendWithZepto(payload);
      return;

    case 'resend':
      await sendWithResend(payload);
      return;

    case 'sendbyte':
      await sendWithSendByte(payload);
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
    logger.info(
      {
        event: 'email_dispatch_started',
        to: data.to,
        type: data.type,
        subject: payload.subject,
        provider: emailConfig.provider,
        cycleName: data.cycleName,
        assessmentUrl: data.assessmentUrl,
        pmName: data.pmName,
      },
      'Dispatching email',
    );
    try {
      await dispatchEmail(payload);
    } catch (err) {
      logger.error(
        {
          event: 'email_dispatch_failed',
          err,
          to: data.to,
          type: data.type,
          subject: payload.subject,
          provider: emailConfig.provider,
        },
        'Email dispatch failed',
      );
      throw err;
    }

    logger.info(
      {
        event: 'email_dispatch_completed',
        to: data.to,
        type: data.type,
        subject: payload.subject,
        provider: emailConfig.provider,
      },
      'Email accepted by configured transport',
    );
  },
};
