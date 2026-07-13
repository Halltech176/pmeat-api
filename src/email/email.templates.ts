import { appConfig } from '../config';
import { EmailJobData } from '../jobs/job.types';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

type EmailTemplateName = EmailJobData['type'];

interface TemplateDefinition {
  subject: string | ((data: EmailJobData) => string);
  visual: TemplateVisualDefinition;
}

type TemplateContext = Record<string, string | undefined>;
type TemplateVisualTone = 'info' | 'success' | 'warn' | 'alert' | 'neutral';

interface TemplateVisuals {
  headerDate?: string;
  stripLabel?: string;
  badgeLabel?: string;
  badgeTone: TemplateVisualTone;
  title: string;
  footerText: string;
}

type TemplateVisualDefinition = TemplateVisuals | ((data: EmailJobData) => TemplateVisuals);

const defaultFooterText =
  'This is a system-generated notification from the PMEAT platform. If you have questions about your account or assessment, please contact your administrator.';

const templateDefinitions: Record<EmailTemplateName, TemplateDefinition> = {
  welcome: {
    subject: 'Your PMEAT Account is Ready',
    visual: {
      headerDate: 'Account Activated',
      stripLabel: 'Welcome',
      badgeLabel: 'Account Ready',
      badgeTone: 'success',
      title: 'Your PMEAT Account is Ready',
      footerText: defaultFooterText,
    },
  },
  invite: {
    subject: "You've Been Invited to PMEAT",
    visual: {
      headerDate: 'Account Access',
      stripLabel: 'Invitation',
      badgeLabel: 'New Invitation',
      badgeTone: 'info',
      title: "You've Been Invited to PMEAT",
      footerText:
        'This message was sent because you were added to the PMEAT platform by a system administrator. If you were not expecting this invitation, please disregard this email.',
    },
  },
  password_reset: {
    subject: 'Reset Your PMEAT Password',
    visual: {
      headerDate: 'Security',
      stripLabel: 'Password Reset',
      badgeLabel: 'Reset Requested',
      badgeTone: 'warn',
      title: 'Reset Your PMEAT Password',
      footerText:
        'If you did not request this password reset, you can ignore this email and your account will remain unchanged.',
    },
  },
  password_changed: {
    subject: 'Your Password Has Been Changed',
    visual: {
      headerDate: 'Security',
      stripLabel: 'Password Updated',
      badgeLabel: 'Password Changed',
      badgeTone: 'success',
      title: 'Your Password Has Been Changed',
      footerText:
        'If you did not make this change, contact your administrator immediately so your account can be reviewed.',
    },
  },
  account_suspended: {
    subject: 'Your PMEAT Account Has Been Deactivated',
    visual: {
      headerDate: 'Account Status',
      stripLabel: 'Access Update',
      badgeLabel: 'Account Deactivated',
      badgeTone: 'alert',
      title: 'Your PMEAT Account Has Been Deactivated',
      footerText:
        'If you believe this change was made in error, please contact your administrator for assistance.',
    },
  },
  account_reactivated: {
    subject: 'Your PMEAT Account Has Been Reactivated',
    visual: {
      headerDate: 'Account Status',
      stripLabel: 'Access Update',
      badgeLabel: 'Account Reactivated',
      badgeTone: 'success',
      title: 'Your PMEAT Account Has Been Reactivated',
      footerText: defaultFooterText,
    },
  },
  assessment_assigned: {
    subject: (data) =>
      data.feedbackPmCount && Number(data.feedbackPmCount) > 1
        ? `You have feedback requests for ${data.feedbackPmCount} PMs`
        : data.pmName
          ? `${data.pmName} needs your Feedback`
          : 'You Have a New Assessment Waiting on PMEAT',
    visual: (data) =>
      data.pmName || (data.feedbackPmCount && Number(data.feedbackPmCount) > 1)
        ? {
            badgeTone: 'info',
            title:
              data.feedbackPmCount && Number(data.feedbackPmCount) > 1
                ? `Share Feedback for ${data.feedbackPmCount} Partnership Managers`
                : `Share Feedback for ${data.pmName}`,
            footerText:
              'Your input helps provide a more balanced view of partnership management and development needs.',
          }
        : {
            headerDate: 'Assessment Assigned',
            stripLabel: 'Assessment',
            badgeLabel: 'New Assignment',
            badgeTone: 'info',
            title: 'You Have a New Assessment',
            footerText: defaultFooterText,
          },
  },
  assessment_reminder: {
    subject: (data) => {
      if (data.feedbackPmCount && Number(data.feedbackPmCount) > 1) {
        if (data.daysRemaining === '1') {
          return `Final Reminder: ${data.feedbackPmCount} feedback windows close tomorrow`;
        }
        if (data.daysRemaining === '3') {
          return `Reminder: ${data.feedbackPmCount} feedback windows closing soon`;
        }
        return `Reminder: ${data.feedbackPmCount} pending feedback requests`;
      }
      if (data.pmName) {
        if (data.daysRemaining === '1') return 'Final Reminder: Feedback Window Closes Tomorrow';
        if (data.daysRemaining === '3') return 'Reminder: Feedback Window Closing Soon';
        return 'Reminder: Feedback Request Pending';
      }
      if (data.daysRemaining === '1') return 'Final Reminder: Assessment Closes Tomorrow';
      if (data.daysRemaining === '3') return 'Reminder: Assessment Deadline Approaching';
      return 'Assessment Window Closes in 7 Days';
    },
    visual: (data) => {
      const isFinalReminder = data.daysRemaining === '1';
      const isFeedback = Boolean(data.pmName);

      return {
        headerDate: isFinalReminder ? 'Final Reminder' : 'Reminder',
        stripLabel: isFeedback ? 'Feedback Reminder' : 'Assessment Reminder',
        badgeLabel: isFinalReminder ? 'Urgent Action' : 'Pending Action',
        badgeTone: isFinalReminder ? 'alert' : 'warn',
        title: isFeedback
          ? `Reminder to Submit Feedback${data.pmName ? ` for ${data.pmName}` : ''}`
          : 'Reminder to Complete Your Assessment',
        footerText: isFinalReminder
          ? 'This is the final reminder before the assessment window closes.'
          : defaultFooterText,
      };
    },
  },
  assessment_started: {
    subject: `${appConfig.name} assessment started`,
    visual: {
      headerDate: 'Assessment Progress',
      stripLabel: 'Assessment Started',
      badgeLabel: 'In Progress',
      badgeTone: 'info',
      title: 'Assessment Started',
      footerText: 'A follow-up notification is sent after submission or when review begins.',
    },
  },
  assessment_submitted: {
    subject: 'Assessment Submitted Successfully',
    visual: {
      headerDate: 'Submission Received',
      stripLabel: 'Assessment Submitted',
      badgeLabel: 'Submitted',
      badgeTone: 'success',
      title: 'Your Assessment Has Been Submitted',
      footerText: 'You will be notified when results and feedback are available for review.',
    },
  },
  assessment_closed: {
    subject: (data) => (data.pmName ? 'Feedback Window Closed' : 'Assessment Window Closed'),
    visual: (data) => ({
      headerDate: 'Window Closed',
      stripLabel: data.pmName ? 'Feedback Closed' : 'Assessment Closed',
      badgeLabel: 'No Further Action',
      badgeTone: 'neutral',
      title: data.pmName ? 'Feedback Window Closed' : 'Assessment Window Closed',
      footerText: defaultFooterText,
    }),
  },
  all_feedback_received: {
    subject: 'Assessment Ready for Your Review',
    visual: {
      headerDate: 'Review Ready',
      stripLabel: 'Supervisor Review',
      badgeLabel: 'Review Needed',
      badgeTone: 'info',
      title: 'Assessment Ready for Your Review',
      footerText: 'Your review helps complete the assessment process and unlock final publication.',
    },
  },
  supervisor_review_pending: {
    subject: 'Supervisor Review Pending',
    visual: {
      headerDate: 'Supervisor Action',
      stripLabel: 'Review Pending',
      badgeLabel: 'Pending Review',
      badgeTone: 'warn',
      title: 'Supervisor Review Pending',
      footerText:
        'This notification is sent when assessment submissions are waiting for supervisor commentary.',
    },
  },
  results_published: {
    subject: `${appConfig.name} assessment results available`,
    visual: {
      headerDate: 'Results Available',
      stripLabel: 'Assessment Results',
      badgeLabel: 'Results Ready',
      badgeTone: 'success',
      title: 'Your Results Are Available',
      footerText:
        'Your report includes the final summary, strengths, development priorities, and recommendations.',
    },
  },
  supervisor_results_published: {
    subject: `${appConfig.name} results published successfully`,
    visual: {
      headerDate: 'Publication Complete',
      stripLabel: 'Results Published',
      badgeLabel: 'Completed',
      badgeTone: 'success',
      title: 'Results Published Successfully',
      footerText:
        'The participant can now access the final results. Thank you for completing the review.',
    },
  },
  draft_cycle_overdue: {
    subject: (data) => {
      const count = Number(data.overdueCycleCount ?? '1');
      return count > 1
        ? `${appConfig.name} ${count} cycles awaiting publication`
        : `${appConfig.name} cycle awaiting publication`;
    },
    visual: (data) => {
      const count = Number(data.overdueCycleCount ?? '1');
      return {
        headerDate: 'Cycle Alert',
        stripLabel: 'Publication Needed',
        badgeLabel: count > 1 ? `${count} Cycles Overdue` : 'Cycle Overdue',
        badgeTone: 'warn',
        title: count > 1 ? 'Draft Cycles Awaiting Publication' : 'Cycle Awaiting Publication',
        footerText:
          'This alert helps prevent missed assessment windows caused by unpublished draft cycles.',
      };
    },
  },
  feedback_submitted: {
    subject: 'New Feedback Submitted',
    visual: {
      headerDate: 'New Submission',
      stripLabel: 'Feedback Received',
      badgeLabel: 'Feedback Added',
      badgeTone: 'info',
      title: 'New Feedback Submitted',
      footerText:
        'The new submission is now available in PMEAT alongside the rest of the assessment materials.',
    },
  },
  report_ready: {
    subject: 'Your Assessment Report is Ready',
    visual: {
      headerDate: 'Report Available',
      stripLabel: 'Assessment Report',
      badgeLabel: 'Report Ready',
      badgeTone: 'success',
      title: 'Your Assessment Report is Ready',
      footerText:
        'We encourage you to review your results, available feedback, and recommendations carefully.',
    },
  },
};

const baseLayout = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{{title}}</title>
    <style>
      body, table, td, p, a { font-family: Arial, Helvetica, sans-serif; }
      .email-shell { background: #e8eeee; padding: 24px 12px; }
      .email-card { width: 100%; max-width: 640px; background: #ffffff; border-radius: 6px; overflow: hidden; border: 1px solid #d7e4e4; }
      .email-header { background: #55B6B2; padding: 28px 32px; }
      .logo-name { color: #ffffff; font-size: 16px; font-weight: 800; letter-spacing: 3px; text-transform: uppercase; }
      .logo-org { color: #0d2b2b; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; }
      .header-date { color: #0d2b2b; font-size: 11px; font-weight: 600; text-align: right; }
      .email-strip { background: #f2f8f8; border-bottom: 1px solid #d8eaea; padding: 12px 32px; }
      .strip-label { color: #0d2b2b; font-size: 10px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; }
      .email-body { padding: 40px 32px 36px; color: #3a5252; font-size: 14px; line-height: 1.8; }
      .badge { display: inline-block; padding: 6px 12px; border-radius: 2px; font-size: 10px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; margin-bottom: 20px; }
      .badge-info { background: #e0efef; color: #0b3a3a; }
      .badge-success { background: #e0ede7; color: #0a3020; }
      .badge-warn { background: #fbf3e0; color: #5a3a00; }
      .badge-alert { background: #f8eaea; color: #5a1010; }
      .badge-neutral { background: #eef4f4; color: #1a3a3a; }
      .greeting { color: #7a9a9a; font-size: 13px; margin: 0 0 8px; }
      .email-title { color: #0d2b2b; font-family: Georgia, 'Times New Roman', serif; font-size: 28px; line-height: 1.25; font-weight: 400; margin: 0 0 24px; }
      .email-copy { margin: 0 0 16px; }
      .detail-table { width: 100%; margin: 28px 0; border: 1px solid #d0e6e6; border-radius: 4px; background: #f5fafa; }
      .detail-label { padding: 14px 16px 6px; color: #5b7676; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
      .detail-value { padding: 0 16px 14px; color: #0d2b2b; font-size: 13px; text-align: left; }
      .cta-cell { padding-top: 16px; }
      .cta-btn { display: inline-block; padding: 14px 30px; background: #2E6765; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 12px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; transition: background-color 0.2s ease; }
      .cta-btn:hover { background: #1e4f4d !important; }
      .cta-btn-urgent { background: #1e4f4d; }
      .cta-btn-urgent:hover { background: #0d3a38 !important; }
      .email-footer { background: #55B6B2; padding: 24px 32px; color: #0d2b2b; font-size: 11px; line-height: 1.7; font-weight: 500; }
      .footer-logo { color: #ffffff; font-size: 12px; font-weight: 800; letter-spacing: 2.5px; text-transform: uppercase; }

      @media only screen and (max-width: 680px) {
        .email-shell { padding: 16px 8px !important; }
        .email-header, .email-strip, .email-body, .email-footer { padding-left: 20px !important; padding-right: 20px !important; }
        .header-stack, .header-right { display: block !important; width: 100% !important; text-align: left !important; }
        .email-title { font-size: 24px !important; }
      }
    </style>
  </head>
  <body style="margin: 0; background: #e8eeee;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-shell" style="width: 100%; background: #e8eeee; padding: 24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-card" style="width: 100%; max-width: 640px; background: #ffffff; border: 1px solid #d7e4e4; border-radius: 6px; overflow: hidden;">
            <tr>
              <td class="email-header" style="background: #55B6B2; padding: 28px 32px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td class="header-stack" style="vertical-align: middle;">
                      <div>
                        <div class="logo-name" style="color: #ffffff; font-size: 16px; font-weight: 800; letter-spacing: 3px; text-transform: uppercase;">{{appName}}</div>
                        <div class="logo-org" style="color: #0d2b2b; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase;">Partners Worldwide</div>
                      </div>
                    </td>
                    <td class="header-right" align="right" valign="middle" style="vertical-align: middle;">
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            {{#stripLabel}}
            <tr>
              <td class="email-strip" style="background: #f2f8f8; border-bottom: 1px solid #d8eaea; padding: 12px 32px;">
                <span class="strip-label" style="color: #0d2b2b; font-size: 10px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase;">{{stripLabel}}</span>
              </td>
            </tr>
            {{/stripLabel}}
            <tr>
              <td class="email-body" style="padding: 40px 32px 36px; color: #3a5252; font-size: 14px; line-height: 1.8;">

                <p class="greeting" style="color: #7a9a9a; font-size: 13px; margin: 0 0 8px;">Hi {{firstName}},</p>
                <h1 class="email-title" style="color: #0d2b2b; font-family: Georgia, 'Times New Roman', serif; font-size: 28px; line-height: 1.25; font-weight: 400; margin: 0 0 24px;">{{visualTitle}}</h1>
                {{{bodyHtml}}}
              </td>
            </tr>
            <tr>
              <td class="email-footer" style="background: #55B6B2; padding: 24px 32px; color: #0d2b2b; font-size: 11px; line-height: 1.7; font-weight: 500;">
                <div class="footer-logo" style="color: #ffffff; font-size: 12px; font-weight: 800; letter-spacing: 2.5px; text-transform: uppercase; margin-bottom: 8px;">{{appName}}</div>
                <div>{{footerText}}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

const templateBodies: Record<EmailTemplateName, string> = {
  invite: `
    {{#isSupervisorRole}}
    <p class="email-copy">You've been invited to join PMEAT, Partners Worldwide's platform for performance assessments, feedback, and professional development.</p>
    <p class="email-copy">As a Supervisor, you'll use PMEAT to review assessments, provide comments, and support the development of your assigned Partnership Managers.</p>
    {{/isSupervisorRole}}
    {{#isBaRole}}
    <p class="email-copy">You've been invited to join PMEAT, Partners Worldwide's platform for performance assessments, feedback, and professional development.</p>
    <p class="email-copy">As a Business Affiliate, you'll use PMEAT to provide feedback that contributes to Partnership Manager assessments and development.</p>
    {{/isBaRole}}
    {{#isLciRole}}
    <p class="email-copy">You've been invited to join PMEAT, Partners Worldwide's platform for performance assessments, feedback, and professional development.</p>
    <p class="email-copy">As a Local Community Institution representative, you'll use PMEAT to provide feedback that supports Partnership Manager development.</p>
    {{/isLciRole}}
    {{#isPmRole}}
    <p class="email-copy">You've been invited to join PMEAT, Partners Worldwide's platform for performance assessments, feedback, and professional development.</p>
    <p class="email-copy">As a Partnership Manager, you'll use PMEAT to complete assessments, track your progress, and receive personalised recommendations for growth.</p>
    {{/isPmRole}}
    {{#showGenericInvite}}
    <p class="email-copy">You have been invited to join PMEAT, Partners Worldwide's platform for assessments, feedback, performance reviews, and development recommendations.</p>
    {{/showGenericInvite}}
    <p class="email-copy">To get started, please activate your account by creating your login credentials.</p>
    {{#inviteUrl}}<table role="presentation" cellspacing="0" cellpadding="0"><tr><td class="cta-cell"><a href="{{inviteUrl}}" class="cta-btn">Activate Account</a></td></tr></table>{{/inviteUrl}}
  `,
  welcome: `
    {{#isPmRole}}
    <p class="email-copy">Your PMEAT account has been successfully activated, and we're pleased to have you on board.</p>
    <p class="email-copy">You can now access your dashboard, complete assigned assessments, track your progress, and view assessment results and recommendations when available.</p>
    {{/isPmRole}}
    {{#isSupervisorRole}}
    <p class="email-copy">Your PMEAT account has been successfully activated.</p>
    <p class="email-copy">You can now access your dashboard to review assessments, view stakeholder feedback, provide comments, and support the development of your assigned Partnership Managers.</p>
    {{/isSupervisorRole}}
    {{#isLciRole}}
    <p class="email-copy">Your PMEAT account has been successfully activated. You can now access your dashboard to provide feedback when requested as part of PMEAT's assessment and development process.</p>
    <p class="email-copy">Your feedback helps provide valuable insights that support Partnership Manager development and partnership effectiveness.</p>
    {{/isLciRole}}
    {{#isBaRole}}
    <p class="email-copy">Your PMEAT account has been successfully activated. You can now access your dashboard to provide feedback when requested as part of PMEAT's assessment and development process.</p>
    <p class="email-copy">Your feedback helps provide valuable insights that support Partnership Manager development and partnership effectiveness.</p>
    {{/isBaRole}}
    {{#showGenericWelcome}}
    <p class="email-copy">Your PMEAT account has been successfully activated.</p>
    {{/showGenericWelcome}}
    {{#dashboardUrl}}<table role="presentation" cellspacing="0" cellpadding="0"><tr><td class="cta-cell"><a href="{{dashboardUrl}}" class="cta-btn">Go to Dashboard</a></td></tr></table>{{/dashboardUrl}}
  `,
  password_reset: `
    <p class="email-copy">We got a request to reset the password for your PMEAT account.</p>
    <p class="email-copy">If you made this request, use the button below to create a new password.</p>
    <p class="email-copy">If you did not request a password reset, you can ignore this email, and your account will stay exactly as it is.</p>
    {{#resetUrl}}<table role="presentation" cellspacing="0" cellpadding="0"><tr><td class="cta-cell"><a href="{{resetUrl}}" class="cta-btn">Reset Password</a></td></tr></table>{{/resetUrl}}
  `,
  password_changed: `
    <p class="email-copy">This is a confirmation that the password for your PMEAT account was changed successfully.</p>
    <p class="email-copy">If you made this change, no further action is required.</p>
    <p class="email-copy">If this wasn't you, please reach out to your administrator right away so they can look into it.</p>
  `,
  account_suspended: `
    <p class="email-copy">Your PMEAT account has been deactivated, which means you won't be able to sign in for now.</p>
    <p class="email-copy">If you believe this change was made in error or require further clarification, please contact your administrator, as they will be in the best position to sort it out.</p>
  `,
  account_reactivated: `
    <p class="email-copy">Good news. Your PMEAT account has been reactivated, and you're ready to pick up right where you left off.</p>
    <p class="email-copy">Sign in anytime to access your assessments, feedback, reports, and everything else on the platform.</p>
    {{#dashboardUrl}}<table role="presentation" cellspacing="0" cellpadding="0"><tr><td class="cta-cell"><a href="{{dashboardUrl}}" class="cta-btn">Access Account</a></td></tr></table>{{/dashboardUrl}}
  `,
  assessment_assigned: `
    {{#isFeedback}}
    {{#hasMultipleFeedbackPms}}
    <p class="email-copy">You have been invited to provide feedback for <strong>{{feedbackPmCount}} Partnership Managers</strong> in the current assessment cycle.</p>
    <p class="email-copy">Pending feedback requests: {{pmNames}}.</p>
    {{/hasMultipleFeedbackPms}}
    {{#hasSingleFeedbackPm}}
    <p class="email-copy">You have been invited to provide feedback for {{pmName}} as part of an ongoing assessment cycle. Your feedback can provide valuable perspectives on partnership management activities and help contribute to a more balanced assessment process.</p>
    {{/hasSingleFeedbackPm}}
    <table role="presentation" cellspacing="0" cellpadding="0" class="detail-table">
      <tr>
        <td class="detail-label">Feedback opens</td>
      </tr>
      <tr>
        <td class="detail-value">{{startDate}}</td>
      </tr>
      <tr>
        <td class="detail-label">Feedback closes</td>
      </tr>
      <tr>
        <td class="detail-value">{{endDate}}</td>
      </tr>
    </table>
    <p class="email-copy">Participation is voluntary, but your input is highly valued. If you choose to participate, please submit your feedback before the closing date.</p>
    {{#hasInviteAction}}<p class="email-copy">Activate your PMEAT account before the deadline to access this feedback request.</p><a href="{{inviteUrl}}" class="cta-btn">Accept Invitation</a>{{/hasInviteAction}}
    {{#hasAssessmentAction}}<a href="{{assessmentUrl}}" class="cta-btn">Provide Feedback</a>{{/hasAssessmentAction}}
    {{/isFeedback}}
    {{#isAssessment}}
    <p class="email-copy">You have been assigned a new assessment on PMEAT.</p>
    <p class="email-copy">The assessment contains questions designed to help evaluate your experiences, performance, and development needs. You'll be asked to respond to a series of questions by selecting either a Yes/No response or a rating from A-E, along with a narrative example to support your response.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" class="detail-table">
      <tr>
        <td class="detail-label">Assessment opens</td>
      </tr>
      <tr>
        <td class="detail-value">{{startDate}}</td>
      </tr>
      <tr>
        <td class="detail-label">Assessment closes</td>
      </tr>
      <tr>
        <td class="detail-value">{{endDate}}</td>
      </tr>
    </table>
    <p class="email-copy">Please complete and submit your assessment before the submission date.</p>
    {{#hasInviteAction}}<p class="email-copy">Accept your PMEAT invitation before the deadline to access and complete this assessment.</p><a href="{{inviteUrl}}" class="cta-btn">Accept Invitation</a>{{/hasInviteAction}}
    {{#hasAssessmentAction}}<a href="{{assessmentUrl}}" class="cta-btn">Start Assessment</a>{{/hasAssessmentAction}}
    {{/isAssessment}}
  `,
  assessment_reminder: `
    {{#isFeedback}}
    {{#hasMultipleFeedbackPms}}
    {{#daysRemainingIs7}}<p class="email-copy">You have pending feedback requests for {{feedbackPmCount}} Partnership Managers in this cycle.</p><p class="email-copy">There are 7 days remaining before the feedback window closes.</p>{{/daysRemainingIs7}}
    {{#daysRemainingIs3}}<p class="email-copy">Reminder: feedback requests are still pending for {{feedbackPmCount}} Partnership Managers. Please submit your feedback within the next 3 days.</p>{{/daysRemainingIs3}}
    {{#daysRemainingIs1}}<p class="email-copy">Final reminder: feedback windows for {{feedbackPmCount}} Partnership Managers close tomorrow.</p>{{/daysRemainingIs1}}
    <p class="email-copy">Pending feedback requests: {{pmNames}}.</p>
    {{/hasMultipleFeedbackPms}}
    {{#hasSingleFeedbackPm}}
    {{#daysRemainingIs7}}<p class="email-copy">You have a pending feedback request for {{pmName}}. Your feedback can provide valuable insights that support the overall assessment process.</p><p class="email-copy">There are 7 days remaining before the feedback window closes.</p>{{/daysRemainingIs7}}
    {{#daysRemainingIs3}}<p class="email-copy">This is a reminder that you have an outstanding feedback request for {{pmName}}. If you would like to participate, please submit your feedback before the feedback window closes in 3 days.</p>{{/daysRemainingIs3}}
    {{#daysRemainingIs1}}<p class="email-copy">The feedback window for {{pmName}} closes tomorrow. If you wish to contribute feedback, please submit your response before the deadline.</p>{{/daysRemainingIs1}}
    {{/hasSingleFeedbackPm}}
    {{#hasInviteAction}}<p class="email-copy">Your PMEAT invitation is still pending. Accept it now to access and complete your feedback requests.</p><a href="{{inviteUrl}}" class="cta-btn {{#daysRemainingIs1}}cta-btn-urgent{{/daysRemainingIs1}}">Accept Invitation</a>{{/hasInviteAction}}
    {{#hasAssessmentAction}}<a href="{{assessmentUrl}}" class="cta-btn {{#daysRemainingIs1}}cta-btn-urgent{{/daysRemainingIs1}}">Provide Feedback</a>{{/hasAssessmentAction}}
    {{/isFeedback}}
    {{#isAssessment}}
    {{#daysRemainingIs7}}<p class="email-copy">This is a reminder that your assessment is still awaiting submission.</p><p class="email-copy">There are 7 days remaining before the assessment window closes. Please complete any outstanding questions and submit your responses before the deadline.</p>{{/daysRemainingIs7}}
    {{#daysRemainingIs3}}<p class="email-copy">Your assessment has not yet been submitted.</p><p class="email-copy">With 3 days remaining before the assessment window closes, we encourage you to complete your responses and submit your assessment as soon as possible.</p>{{/daysRemainingIs3}}
    {{#daysRemainingIs1}}<p class="email-copy">This is a final reminder that your assessment is still pending, and the assessment window closes tomorrow. Please complete any remaining questions and submit your assessment before the deadline.</p>{{/daysRemainingIs1}}
    {{#hasInviteAction}}<p class="email-copy">Your PMEAT invitation is still pending. Accept it now so you can complete the assessment before it closes.</p><a href="{{inviteUrl}}" class="cta-btn {{#daysRemainingIs1}}cta-btn-urgent{{/daysRemainingIs1}}">Accept Invitation</a>{{/hasInviteAction}}
    {{#hasAssessmentAction}}<a href="{{assessmentUrl}}" class="cta-btn {{#daysRemainingIs1}}cta-btn-urgent{{/daysRemainingIs1}}">{{#daysRemainingIs1}}Complete Assessment{{/daysRemainingIs1}}{{#daysRemainingIs3}}Continue Assessment{{/daysRemainingIs3}}{{#daysRemainingIs7}}Continue Assessment{{/daysRemainingIs7}}</a>{{/hasAssessmentAction}}
    {{/isAssessment}}
  `,
  assessment_started: `
    <p class="email-copy">{{pmName}} has started <strong>{{cycleName}}</strong>.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" class="detail-table">
      <tr>
        <td class="detail-label">Assessment opens</td>
      </tr>
      <tr>
        <td class="detail-value">{{startDate}}</td>
      </tr>
      <tr>
        <td class="detail-label">Assessment closes</td>
      </tr>
      <tr>
        <td class="detail-value">{{endDate}}</td>
      </tr>
    </table>
    <a href="{{assessmentUrl}}" class="cta-btn">Open Assessment</a>
  `,
  assessment_submitted: `
    <p class="email-copy">Thank you for completing your assessment. Your responses have been received successfully and will form part of the overall assessment process.</p>
    <p class="email-copy">You will be notified when results become available.</p>
    <a href="{{assessmentUrl}}" class="cta-btn">View Submission</a>
  `,
  assessment_closed: `
    {{#isFeedback}}<p class="email-copy">The feedback window for the current assessment cycle has now closed. Thank you for your consideration and participation, where applicable. No further action is required at this time.</p>{{/isFeedback}}
    {{#isAssessment}}<p class="email-copy">The assessment window for the current cycle has now closed. Thank you for your participation. No further action is required at this time.</p>{{/isAssessment}}
  `,
  all_feedback_received: `
    <p class="email-copy">All currently available assessment submissions have been received for the Partnership Managers assigned to you. These may include the PM's self-assessments, stakeholder feedback submissions, and supporting evidence where provided.</p>
    <p class="email-copy">Your review and comments are now required to progress the assessment process.</p>
    <a href="{{assessmentUrl}}" class="cta-btn">Review Assessment</a>
  `,
  supervisor_review_pending: `
    <p class="email-copy">An assessment is awaiting your review and comment. Your input is required to provide context, guidance, and recommendations before the assessment process can be completed.</p>
    <p class="email-copy">Please review the available submissions and provide your comments at your earliest convenience.</p>
    <a href="{{assessmentUrl}}" class="cta-btn">Complete Review</a>
  `,
  results_published: `
    <p class="email-copy">Your assessment results for <strong>{{cycleName}}</strong> are now ready.</p>
    <p class="email-copy">Your report includes the final summary, strengths, development priorities, and recommendations.</p>
    <a href="{{reportUrl}}" class="cta-btn">View Results</a>
  `,
  supervisor_results_published: `
    <p class="email-copy">The review process for <strong>{{pmName}}</strong> in <strong>{{cycleName}}</strong> is complete.</p>
    <p class="email-copy">The participant can now access the final results. Thank you for completing the review.</p>
  `,
  draft_cycle_overdue: `
    {{#hasMultipleOverdueCycles}}
    <p class="email-copy"><strong>{{overdueCycleCount}} draft cycles</strong> have reached or passed their start dates and are still unpublished.</p>
    <p class="email-copy">Affected cycles: {{overdueCycleNames}}.</p>
    <p class="email-copy">Please review and publish, reschedule, or cancel these cycles to avoid missed assessment windows.</p>
    <a href="{{assessmentUrl}}" class="cta-btn">Review Draft Cycles</a>
    {{/hasMultipleOverdueCycles}}
    {{#hasSingleOverdueCycle}}
    <p class="email-copy"><strong>{{cycleName}}</strong> was scheduled to start on {{startDate}}, but it is still in draft.</p>
    <p class="email-copy">Please review the cycle details and publish or reschedule it.</p>
    <a href="{{assessmentUrl}}" class="cta-btn">Review Cycle</a>
    {{/hasSingleOverdueCycle}}
  `,
  feedback_submitted: `
    <p class="email-copy">New feedback has been submitted for a Partnership Manager assigned to you. The feedback is now available for review and will be included as part of the assessment process.</p>
    <p class="email-copy">You can access PMEAT to review the submission alongside other assessment information.</p>
    <a href="{{assessmentUrl}}" class="cta-btn">Review Feedback</a>
  `,
  report_ready: `
    <p class="email-copy">Your assessment report is now available on PMEAT. The report provides a summary of your assessment outcomes, available stakeholder feedback, supervisor commentary, and recommended development areas.</p>
    <p class="email-copy">We encourage you to review your results, available feedback, and recommendations to better understand your strengths and development opportunities.</p>
    <a href="{{reportUrl}}" class="cta-btn">View Report</a>
  `,
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderString(template: string, context: TemplateContext): string {
  let withSections = template;
  const sectionPattern = /{{#\s*([\w]+)\s*}}([\s\S]*?){{\/\s*\1\s*}}/g;
  while (sectionPattern.test(withSections)) {
    sectionPattern.lastIndex = 0;
    withSections = withSections.replace(sectionPattern, (_, key: string, body: string) =>
      context[key] ? body : '',
    );
  }

  return withSections
    .replace(/{{{\s*([\w]+)\s*}}}/g, (_, key: string) => context[key] ?? '')
    .replace(/{{\s*([\w]+)\s*}}/g, (_, key: string) => escapeHtml(context[key] ?? ''));
}

function frontendBase(frontendUrl?: string): string {
  return (frontendUrl ?? appConfig.frontendUrl).replace(/\/+$/, '');
}

function dashboardUrl(dashboardTarget?: string): string {
  return frontendBase(dashboardTarget);
}

function withQueryParams(urlValue: string, params: Record<string, string | undefined>): string {
  const url = new URL(urlValue);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article|header|footer|br)>/gi, '\n')
    .replace(/<li>/gi, '- ')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function actionUrl(
  pathname: string,
  token?: string,
  frontendUrl?: string,
  params?: Record<string, string | undefined>,
): string | undefined {
  if (!token) return undefined;
  const targetUrl = frontendUrl ? frontendBase(frontendUrl) : `${frontendBase()}${pathname}`;
  return withQueryParams(targetUrl, { token, ...params });
}

function contextFrom(data: EmailJobData): TemplateContext {
  const baseUrl = dashboardUrl(data.dashboardUrl);
  const normalizedRole = data.roleLabel?.toUpperCase();
  const feedbackPmCount = Number(data.feedbackPmCount ?? '0');
  const overdueCycleCount = Number(data.overdueCycleCount ?? '0');
  return {
    appName: appConfig.name,
    firstName: data.firstName || 'there',
    dashboardUrl: baseUrl,
    inviteUrl:
      data.inviteUrl ??
      actionUrl('/accept-invite', data.token, data.frontendUrl, { email: data.to }),
    resetUrl: data.resetUrl ?? actionUrl('/reset-password', data.token, data.frontendUrl),
    assessmentUrl: data.assessmentUrl ?? `${baseUrl}/assessments`,
    cycleName: data.cycleName,
    startDate: data.startDate,
    endDate: data.endDate,
    assessmentKind: data.assessmentKind,
    roleLabel: data.roleLabel,
    pmName: data.pmName,
    pmNames: data.pmNames,
    feedbackPmCount: data.feedbackPmCount,
    reportUrl: data.reportUrl ?? `${baseUrl}/reports`,
    classification: data.classification,
    overdueCycleCount: data.overdueCycleCount,
    overdueCycleNames: data.overdueCycleNames,
    expiryDate: data.expiryDate,
    submissionDate: data.submissionDate,
    completionDate: data.completionDate,
    generatedDate: data.generatedDate,
    daysRemaining: data.daysRemaining,
    submitterName: data.submitterName,
    hasAttachments: data.attachments?.length ? 'true' : undefined,
    isFeedback: data.pmName || feedbackPmCount > 0 ? 'true' : undefined,
    isAssessment: data.pmName || feedbackPmCount > 0 ? undefined : 'true',
    hasInviteAction: data.inviteUrl ? 'true' : undefined,
    hasAssessmentAction: data.inviteUrl ? undefined : 'true',
    hasMultipleFeedbackPms: feedbackPmCount > 1 ? 'true' : undefined,
    hasSingleFeedbackPm:
      data.pmName || (feedbackPmCount > 0 && feedbackPmCount <= 1) ? 'true' : undefined,
    hasSingleOverdueCycle:
      overdueCycleCount <= 1 || Number.isNaN(overdueCycleCount) ? 'true' : undefined,
    hasMultipleOverdueCycles: overdueCycleCount > 1 ? 'true' : undefined,
    daysRemainingIs1: data.daysRemaining === '1' ? 'true' : undefined,
    daysRemainingIs3: data.daysRemaining === '3' ? 'true' : undefined,
    daysRemainingIs7: data.daysRemaining === '7' ? 'true' : undefined,
    isPmRole: normalizedRole === 'PM' ? 'true' : undefined,
    isSupervisorRole: normalizedRole === 'SUPERVISOR' ? 'true' : undefined,
    isLciRole: normalizedRole === 'LCI' ? 'true' : undefined,
    isBaRole: normalizedRole === 'BA' ? 'true' : undefined,
    hasSpecificWelcomeRole:
      normalizedRole && ['PM', 'SUPERVISOR', 'LCI', 'BA'].includes(normalizedRole)
        ? 'true'
        : undefined,
    showGenericWelcome:
      !normalizedRole || !['PM', 'SUPERVISOR', 'LCI', 'BA'].includes(normalizedRole)
        ? 'true'
        : undefined,
    showGenericInvite:
      !normalizedRole || !['PM', 'SUPERVISOR', 'LCI', 'BA'].includes(normalizedRole)
        ? 'true'
        : undefined,
  };
}

export function renderEmailTemplate(data: EmailJobData): RenderedEmail {
  const definition = templateDefinitions[data.type];
  const context = contextFrom(data);
  const subject =
    typeof definition.subject === 'function' ? definition.subject(data) : definition.subject;
  const visual =
    typeof definition.visual === 'function' ? definition.visual(data) : definition.visual;
  const bodyHtml = renderString(templateBodies[data.type], {
    ...context,
    title: subject,
  });
  const html = renderString(baseLayout, {
    ...context,
    title: subject,
    headerDate: visual.headerDate,
    stripLabel: visual.stripLabel,
    badgeLabel: visual.badgeLabel,
    badgeTone: visual.badgeTone,
    visualTitle: visual.title,
    footerText: visual.footerText,
    bodyHtml,
  });

  return {
    subject,
    html,
    text: htmlToText(html),
  };
}
