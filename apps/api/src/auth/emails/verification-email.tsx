import { DEFAULT_LOCALE, type Locale } from '@asobeast/shared';
import { Translator } from '../../i18n/translator';
import { CallToAction } from '../../mail/call-to-action';
import { FooterLine } from '../../mail/email-footer';
import { EmailLayout } from '../../mail/email-layout';
import { hostOf } from '../../mail/email-links';
import { EmailHeading, EmailParagraph } from '../../mail/email-text';
import { Notice } from '../../mail/notice';
import { renderEmail, type EmailContent } from '../../mail/render-email';

const translator = new Translator();

export interface VerificationEmailProps {
  locale?: Locale;
  origin: string | null;
  address: string;
  link: string;
  hours: number;
}

export function VerificationEmail({
  locale = DEFAULT_LOCALE,
  origin,
  address,
  link,
  hours,
}: VerificationEmailProps) {
  const t = translator.bind(locale, 'mail');
  const message = t('verificationMessage', { address });
  const host = hostOf(origin);
  return (
    <EmailLayout
      locale={locale}
      preview={message}
      origin={origin}
      footer={
        <FooterLine>
          {host
            ? t('verificationFooterAtHost', { host })
            : t('verificationFooter')}
        </FooterLine>
      }
    >
      <EmailHeading>{t('verificationHeading')}</EmailHeading>
      <EmailParagraph>{message}</EmailParagraph>
      <CallToAction href={link} label={t('verificationButton')} />
      <Notice>{t('verificationNotice', { hours })}</Notice>
    </EmailLayout>
  );
}

export function verificationEmail(
  props: VerificationEmailProps,
): Promise<EmailContent> {
  const { locale = DEFAULT_LOCALE } = props;
  return renderEmail(
    translator.format(locale, 'mail', 'verificationSubject'),
    <VerificationEmail {...props} />,
  );
}
