export function generateMagicLinkEmail(url: string): string {
	return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Knowledge Gap Guide Sign-in</title>
  <style>
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
      background-color: #f8f9fa;
    }
    .email-container {
      background-color: #ffffff;
      border: 3px solid #71BBD1;
      border-radius: 24px;
      overflow: hidden;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
    }
    .inner-container {
      background-color: #ffffff;
      margin: 6px;
      border-radius: 18px;
      overflow: hidden;
    }
    .header {
      background-color: #71BBD1;
      color: white;
      padding: 30px 20px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      font-size: 28px;
      font-weight: bold;
    }
    .content {
      padding: 30px 25px;
      background-color: #ffffff;
    }
    .content p {
      margin: 0 0 16px 0;
      font-size: 16px;
      color: #374151;
    }
    .button {
      display: inline-block;
      background-color: #91C7AD;
      color: white !important;
      text-decoration: none;
      padding: 14px 32px;
      border-radius: 25px;
      margin: 24px auto;
      font-weight: 600;
      font-size: 16px;
      text-align: center;
    }
    .button:hover {
      background-color: #7bb89a;
    }
    .button-container {
      text-align: center;
    }
    .footer {
      background-color: #f9fafb;
      padding: 20px;
      text-align: center;
      font-size: 14px;
      color: #6b7280;
      border-top: 1px solid #e5e7eb;
    }
    .footer p {
      margin: 4px 0;
    }
    @media only screen and (max-width: 480px) {
      body {
        padding: 10px;
      }
      .header {
        padding: 20px 15px;
      }
      .header h1 {
        font-size: 24px;
      }
      .content {
        padding: 20px 15px;
      }
      .button {
        padding: 12px 24px;
        font-size: 15px;
      }
    }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="inner-container">
      <div class="header">
        <h1>Knowledge Gap Guide</h1>
      </div>
      <div class="content">
        <p>Thank you for using Knowledge Gap Guide! To sign in to your account, please click the button below:</p>
        <div class="button-container">
          <a href="${url}" class="button">Sign in to Knowledge Gap Guide</a>
        </div>
        <p>This link will expire in 15 minutes. If you didn't request this sign-in link, please ignore this email.</p>
        <p>If the button doesn't work, you can copy and paste the following URL into your browser:</p>
        <p style="word-break: break-all; color: #6b7280; font-size: 14px;">${url}</p>
      </div>
      <div class="footer">
        <p>© ${new Date().getFullYear()} Axelby. All rights reserved.</p>
        <p>This is an automated message, please do not reply to this email.</p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function generateMagicLinkEmailText(url: string): string {
	return `Click here to sign in to Knowledge Gap Guide: ${url}.

This link will expire in 15 minutes. If you didn't request this sign-in link, please ignore this email.

© ${new Date().getFullYear()} Axelby. All rights reserved.
This is an automated message, please do not reply to this email.`;
}

export function generateOtpEmail(otp: string): string {
	return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Knowledge Gap Guide Sign-in Code</title>
  <style>
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
      background-color: #f8f9fa;
    }
    .email-container {
      background-color: #ffffff;
      border: 3px solid #71BBD1;
      border-radius: 24px;
      overflow: hidden;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
    }
    .inner-container {
      background-color: #ffffff;
      margin: 6px;
      border-radius: 18px;
      overflow: hidden;
    }
    .header {
      background-color: #71BBD1;
      color: white;
      padding: 30px 20px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      font-size: 28px;
      font-weight: bold;
    }
    .content {
      padding: 30px 25px;
      background-color: #ffffff;
    }
    .content p {
      margin: 0 0 16px 0;
      font-size: 16px;
      color: #374151;
    }
    .otp-code {
      background-color: #f0fdf4;
      border: 3px solid #91C7AD;
      border-radius: 16px;
      padding: 24px 20px;
      text-align: center;
      margin: 24px 0;
      font-size: 36px;
      font-weight: bold;
      letter-spacing: 8px;
      color: #166534;
      font-family: 'Courier New', monospace;
    }
    .footer {
      background-color: #f9fafb;
      padding: 20px;
      text-align: center;
      font-size: 14px;
      color: #6b7280;
      border-top: 1px solid #e5e7eb;
    }
    .footer p {
      margin: 4px 0;
    }
    .warning {
      background-color: #fef3c7;
      border: 2px solid #f59e0b;
      border-radius: 12px;
      padding: 16px;
      margin: 20px 0;
      color: #92400e;
      font-size: 15px;
    }
    .warning strong {
      color: #78350f;
    }
    @media only screen and (max-width: 480px) {
      body {
        padding: 10px;
      }
      .header {
        padding: 20px 15px;
      }
      .header h1 {
        font-size: 24px;
      }
      .content {
        padding: 20px 15px;
      }
      .otp-code {
        font-size: 28px;
        letter-spacing: 4px;
        padding: 20px 15px;
      }
      .warning {
        padding: 12px;
        font-size: 14px;
      }
    }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="inner-container">
      <div class="header">
        <h1>Knowledge Gap Guide</h1>
      </div>
      <div class="content">
        <p>Thank you for using Knowledge Gap Guide! Here's your verification code to sign in to your account:</p>
        <div class="otp-code">${otp}</div>
        <p>Enter this code on the sign-in page to complete your authentication.</p>
        <div class="warning">
          <strong>Important:</strong> This code will expire in 5 minutes. If you didn't request this code, please ignore this email.
        </div>
        <p>For your security, never share this code with anyone.</p>
      </div>
      <div class="footer">
        <p>© ${new Date().getFullYear()} Axelby. All rights reserved.</p>
        <p>This is an automated message, please do not reply to this email.</p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function generateOtpEmailText(otp: string): string {
	return `Your Knowledge Gap Guide verification code is: ${otp}

Enter this code on the sign-in page to complete your authentication.

This code will expire in 5 minutes. If you didn't request this code, please ignore this email.

For your security, never share this code with anyone.

© ${new Date().getFullYear()} Axelby. All rights reserved.
This is an automated message, please do not reply to this email.`;
}
