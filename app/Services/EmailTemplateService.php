<?php

namespace App\Services;

use App\Models\Setting;

class EmailTemplateService
{
    public static function getBrandContext(): array
    {
        $siteName = 'Png101';
        $siteUrl = rtrim((string) config('app.url', 'https://png101.com'), '/');
        $supportEmail = '';
        $companyName = '';

        try {
            $keys = ['website_name', 'website_url', 'contact_email', 'company_name'];
            $rows = Setting::whereIn('key', $keys)->pluck('value', 'key');

            if (!empty($rows['website_name'])) {
                $siteName = trim((string) $rows['website_name']);
            }
            if (!empty($rows['website_url'])) {
                $siteUrl = rtrim(trim((string) $rows['website_url']), '/');
            }
            if (!empty($rows['contact_email'])) {
                $supportEmail = trim((string) $rows['contact_email']);
            }
            if (!empty($rows['company_name'])) {
                $companyName = trim((string) $rows['company_name']);
            }
        } catch (\Throwable $e) {
            // Use defaults
        }

        return [
            'siteName' => $siteName,
            'siteUrl' => $siteUrl,
            'supportEmail' => $supportEmail,
            'companyName' => $companyName ?: $siteName,
            'year' => date('Y'),
        ];
    }

    private static function renderLayout(array $params): string
    {
        $brand = self::getBrandContext();
        $siteName = htmlspecialchars($brand['siteName'], ENT_QUOTES, 'UTF-8');
        $siteUrl = htmlspecialchars($brand['siteUrl'], ENT_QUOTES, 'UTF-8');
        $companyName = htmlspecialchars($brand['companyName'], ENT_QUOTES, 'UTF-8');
        $supportEmail = htmlspecialchars($brand['supportEmail'], ENT_QUOTES, 'UTF-8');
        $year = $brand['year'];

        $title = htmlspecialchars((string) ($params['title'] ?? $brand['siteName']), ENT_QUOTES, 'UTF-8');
        $preheader = htmlspecialchars((string) ($params['preheader'] ?? ''), ENT_QUOTES, 'UTF-8');
        $badge = htmlspecialchars((string) ($params['badge'] ?? 'Account Notification'), ENT_QUOTES, 'UTF-8');
        $heading = htmlspecialchars((string) ($params['heading'] ?? ''), ENT_QUOTES, 'UTF-8');
        $bodyHtml = (string) ($params['bodyHtml'] ?? '');
        $footerNote = htmlspecialchars(
            (string) ($params['footerNote'] ?? 'This is an automated transactional message sent from your account.'),
            ENT_QUOTES,
            'UTF-8'
        );

        $supportLine = $supportEmail !== ''
            ? "Need help? Contact us at <a href=\"mailto:{$supportEmail}\" style=\"color:#2563eb;text-decoration:none;\">{$supportEmail}</a>."
            : "Visit <a href=\"{$siteUrl}\" style=\"color:#2563eb;text-decoration:none;\">{$siteUrl}</a> for support.";

        return <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>{$title}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f1f5f9;">
    {$preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 32px;background-color:#0f172a;border-bottom:3px solid #2563eb;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" style="font-size:20px;font-weight:800;letter-spacing:-0.3px;color:#ffffff;">
                    <a href="{$siteUrl}" style="color:#ffffff;text-decoration:none;">{$siteName}</a>
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#1e293b;border:1px solid #334155;color:#93c5fd;font-size:11px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
                      {$badge}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;font-weight:800;color:#0f172a;">
                {$heading}
              </h1>
              {$bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#64748b;">
                {$footerNote}
              </p>
              <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#64748b;">
                {$supportLine}
              </p>
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                &copy; {$year} {$companyName}. All rights reserved. &middot; <a href="{$siteUrl}" style="color:#64748b;text-decoration:none;">{$siteUrl}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
HTML;
    }

    public static function smtpTest(): array
    {
        $brand = self::getBrandContext();
        $siteName = $brand['siteName'];
        $timestamp = now()->toDateTimeString() . ' UTC';
        $safeSite = htmlspecialchars($siteName, ENT_QUOTES, 'UTF-8');
        $safeTime = htmlspecialchars($timestamp, ENT_QUOTES, 'UTF-8');

        $bodyHtml = <<<HTML
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
  Your SMTP mail configuration for <strong>{$safeSite}</strong> is active and delivering messages properly.
</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;margin:0 0 18px;">
  <tr>
    <td style="padding:16px 20px;">
      <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#166534;">Connection Status: Verified</p>
      <p style="margin:0;font-size:12px;color:#15803d;">Sent at {$safeTime}</p>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
  Team account invitations, password change confirmations, and optional two-factor email codes will now be delivered through this SMTP server.
</p>
HTML;

        $html = self::renderLayout([
            'title' => "{$siteName} SMTP Configuration Test",
            'preheader' => "Your {$siteName} SMTP email connection is verified and working.",
            'badge' => 'SMTP Verified',
            'heading' => 'SMTP Configuration Test Successful',
            'bodyHtml' => $bodyHtml,
            'footerNote' => 'You received this message because an administrator triggered an SMTP test from the dashboard.',
        ]);

        $text = "SMTP Configuration Test Successful\n\n"
            . "Your SMTP mail configuration for {$siteName} is active and delivering messages properly.\n"
            . "Sent at: {$timestamp}\n\n"
            . "Team invitations, password change confirmations, and optional two-factor email codes will now be delivered through this SMTP server.\n\n"
            . "{$brand['siteUrl']}";

        return [
            'subject' => "{$siteName} SMTP Configuration Test",
            'html' => $html,
            'text' => $text,
        ];
    }

    public static function teamInvite(string $name, string $email, string $passwordPlain, string $loginUrl): array
    {
        $brand = self::getBrandContext();
        $siteName = $brand['siteName'];

        $safeName = htmlspecialchars($name ?: $email, ENT_QUOTES, 'UTF-8');
        $safeEmail = htmlspecialchars($email, ENT_QUOTES, 'UTF-8');
        $safePass = htmlspecialchars($passwordPlain, ENT_QUOTES, 'UTF-8');
        $safeLoginUrl = htmlspecialchars($loginUrl, ENT_QUOTES, 'UTF-8');
        $safeSite = htmlspecialchars($siteName, ENT_QUOTES, 'UTF-8');

        $bodyHtml = <<<HTML
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
  Hello <strong>{$safeName}</strong>,
</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#334155;">
  An administrator has created a team account for you on <strong>{$safeSite}</strong>. Use the credentials below to sign in to the dashboard:
</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:0 0 22px;">
  <tr>
    <td style="padding:18px 20px;">
      <p style="margin:0 0 10px;font-size:13px;color:#475569;">
        <strong style="color:#0f172a;">Login Email:</strong><br>
        <span style="font-family:Consolas,Monaco,monospace;font-size:14px;color:#2563eb;">{$safeEmail}</span>
      </p>
      <p style="margin:0;font-size:13px;color:#475569;">
        <strong style="color:#0f172a;">Temporary Password:</strong><br>
        <span style="font-family:Consolas,Monaco,monospace;font-size:14px;color:#0f172a;background-color:#e2e8f0;padding:2px 8px;border-radius:6px;display:inline-block;margin-top:4px;">{$safePass}</span>
      </p>
    </td>
  </tr>
</table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
  <tr>
    <td align="center" style="border-radius:10px;background-color:#2563eb;">
      <a href="{$safeLoginUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
        Sign In to Team Portal
      </a>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">
  For your security, please update your password from <strong>Profile &amp; Security</strong> after your first sign-in. If the button does not work, copy and paste this link into your browser:<br>
  <a href="{$safeLoginUrl}" style="color:#2563eb;word-break:break-all;">{$safeLoginUrl}</a>
</p>
HTML;

        $html = self::renderLayout([
            'title' => "Your {$siteName} Team Account Credentials",
            'preheader' => "Your {$siteName} team account is ready. Sign in with your email and temporary password.",
            'badge' => 'Team Invitation',
            'heading' => "Welcome to {$siteName}",
            'bodyHtml' => $bodyHtml,
            'footerNote' => 'You received this email because an administrator invited you to join the team dashboard.',
        ]);

        $text = "Welcome to {$siteName}\n\n"
            . "Hello {$name},\n\n"
            . "An administrator has created a team account for you on {$siteName}.\n\n"
            . "Login Email: {$email}\n"
            . "Temporary Password: {$passwordPlain}\n"
            . "Team Portal: {$loginUrl}\n\n"
            . "For your security, please change your password from Profile & Security after your first sign-in.";

        return [
            'subject' => "Your {$siteName} Team Account Credentials",
            'html' => $html,
            'text' => $text,
        ];
    }

    public static function loginVerificationCode(string $name, string $code): array
    {
        $brand = self::getBrandContext();
        $siteName = $brand['siteName'];
        $safeName = htmlspecialchars($name ?: 'Admin', ENT_QUOTES, 'UTF-8');
        $safeCode = htmlspecialchars($code, ENT_QUOTES, 'UTF-8');

        $bodyHtml = <<<HTML
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
  Hello <strong>{$safeName}</strong>,
</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#334155;">
  Use the one-time verification code below to complete your sign-in. This code expires in <strong>10 minutes</strong>.
</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;margin:0 0 20px;">
  <tr>
    <td align="center" style="padding:20px;">
      <span style="font-family:Consolas,Monaco,monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;">{$safeCode}</span>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
  If you did not attempt to sign in, you can safely ignore this email and consider updating your password.
</p>
HTML;

        $html = self::renderLayout([
            'title' => "Your {$siteName} Login Verification Code",
            'preheader' => "Your 6-digit {$siteName} login code is {$code}. It expires in 10 minutes.",
            'badge' => 'Security Code',
            'heading' => 'Sign-In Verification Code',
            'bodyHtml' => $bodyHtml,
            'footerNote' => 'Never share this verification code with anyone. Our team will never ask you for it.',
        ]);

        $text = "Sign-In Verification Code\n\n"
            . "Hello {$name},\n\n"
            . "Use this one-time verification code to complete your sign-in to {$siteName}:\n\n"
            . "{$code}\n\n"
            . "This code expires in 10 minutes. If you did not attempt to sign in, please ignore this email.";

        return [
            'subject' => "Your {$siteName} Login Verification Code",
            'html' => $html,
            'text' => $text,
        ];
    }

    public static function passwordChangeVerification(string $name, string $code): array
    {
        $brand = self::getBrandContext();
        $siteName = $brand['siteName'];
        $safeName = htmlspecialchars($name ?: 'Admin', ENT_QUOTES, 'UTF-8');
        $safeCode = htmlspecialchars($code, ENT_QUOTES, 'UTF-8');

        $bodyHtml = <<<HTML
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
  Hello <strong>{$safeName}</strong>,
</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#334155;">
  We received a request to change the password on your account. Enter the 6-digit verification code below to confirm this change. This code expires in <strong>10 minutes</strong>.
</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;margin:0 0 20px;">
  <tr>
    <td align="center" style="padding:20px;">
      <span style="font-family:Consolas,Monaco,monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;">{$safeCode}</span>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
  If you did not request a password change, do not enter this code—your current password will remain unchanged.
</p>
HTML;

        $html = self::renderLayout([
            'title' => "Confirm Your {$siteName} Password Change",
            'preheader' => "Your 6-digit password change confirmation code is {$code}. It expires in 10 minutes.",
            'badge' => 'Security Confirmation',
            'heading' => 'Confirm Your Password Change',
            'bodyHtml' => $bodyHtml,
            'footerNote' => 'Never share this verification code with anyone. Your password will not change until this code is entered.',
        ]);

        $text = "Confirm Your Password Change\n\n"
            . "Hello {$name},\n\n"
            . "We received a request to change the password on your {$siteName} account.\n\n"
            . "Verification Code: {$code}\n\n"
            . "This code expires in 10 minutes. If you did not request this change, you can safely ignore this email.";

        return [
            'subject' => "Confirm Your {$siteName} Password Change",
            'html' => $html,
            'text' => $text,
        ];
    }

    public static function passwordResetLink(string $name, string $resetUrl): array
    {
        $brand = self::getBrandContext();
        $siteName = $brand['siteName'];
        $safeName = htmlspecialchars($name ?: 'Team Member', ENT_QUOTES, 'UTF-8');
        $safeUrl = htmlspecialchars($resetUrl, ENT_QUOTES, 'UTF-8');
        $safeSite = htmlspecialchars($siteName, ENT_QUOTES, 'UTF-8');

        $bodyHtml = <<<HTML
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
  Hello <strong>{$safeName}</strong>,
</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#334155;">
  We received a request to reset the password for your <strong>{$safeSite}</strong> team account. Click the button below to choose a new password. This link expires in <strong>60 minutes</strong>.
</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
  <tr>
    <td align="center" style="border-radius:10px;background-color:#2563eb;">
      <a href="{$safeUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
        Reset Your Password
      </a>
    </td>
  </tr>
</table>
<p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#64748b;">
  If the button does not work, copy and paste this link into your browser:<br>
  <a href="{$safeUrl}" style="color:#2563eb;word-break:break-all;">{$safeUrl}</a>
</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
  If you did not request a password reset, you can safely ignore this email—your password will remain unchanged.
</p>
HTML;

        $html = self::renderLayout([
            'title' => "Reset Your {$siteName} Password",
            'preheader' => "Reset your {$siteName} team account password. This link expires in 60 minutes.",
            'badge' => 'Password Reset',
            'heading' => 'Reset Your Password',
            'bodyHtml' => $bodyHtml,
            'footerNote' => 'This password reset link is single-use and expires in 60 minutes.',
        ]);

        $text = "Reset Your Password\n\n"
            . "Hello {$name},\n\n"
            . "We received a request to reset the password for your {$siteName} team account.\n\n"
            . "Reset link (expires in 60 minutes):\n{$resetUrl}\n\n"
            . "If you did not request a password reset, you can safely ignore this email.";

        return [
            'subject' => "Reset Your {$siteName} Password",
            'html' => $html,
            'text' => $text,
        ];
    }

    public static function emailChangeVerification(string $name, string $newEmail, string $code): array
    {
        $brand = self::getBrandContext();
        $siteName = $brand['siteName'];
        $safeName = htmlspecialchars($name ?: 'Admin', ENT_QUOTES, 'UTF-8');
        $safeNewEmail = htmlspecialchars($newEmail, ENT_QUOTES, 'UTF-8');
        $safeCode = htmlspecialchars($code, ENT_QUOTES, 'UTF-8');

        $bodyHtml = <<<HTML
<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">
  Hello <strong>{$safeName}</strong>,
</p>
<p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#334155;">
  We received a request to change your login email address to <strong>{$safeNewEmail}</strong>. Enter the 6-digit verification code below to authorize this change. This code expires in <strong>10 minutes</strong>.
</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;margin:0 0 20px;">
  <tr>
    <td align="center" style="padding:20px;">
      <span style="font-family:Consolas,Monaco,monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;">{$safeCode}</span>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">
  Once verified, you will be signed out automatically so you can sign in with your new email address. If you did not request this change, ignore this email and change your password.
</p>
HTML;

        $html = self::renderLayout([
            'title' => "Authorize Your {$siteName} Email Change",
            'preheader' => "Your 6-digit code to authorize changing your email to {$newEmail} is {$code}.",
            'badge' => 'Email Change',
            'heading' => 'Authorize Email Address Change',
            'bodyHtml' => $bodyHtml,
            'footerNote' => 'Never share this verification code with anyone. Your email will not change until this code is entered.',
        ]);

        $text = "Authorize Email Address Change\n\n"
            . "Hello {$name},\n\n"
            . "We received a request to change your {$siteName} login email to {$newEmail}.\n\n"
            . "Verification Code: {$code}\n\n"
            . "This code expires in 10 minutes. Once verified, you will be signed out so you can log in with your new email.";

        return [
            'subject' => "Authorize Your {$siteName} Email Change",
            'html' => $html,
            'text' => $text,
        ];
    }
}
