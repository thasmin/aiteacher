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
    }
    .email-container {
      border: 1px solid #e1e1e1;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 4px 8px rgba(0, 0, 0, 0.05);
    }
    .header {
      background-color: #4a51c3;
      color: white;
      padding: 20px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      font-size: 24px;
    }
    .content {
      padding: 25px;
      background-color: #ffffff;
    }
    .button {
      display: inline-block;
      background-color: #4a51c3;
      color: white !important;
      text-decoration: none;
      padding: 12px 24px;
      border-radius: 4px;
      margin: 20px 0;
      font-weight: bold;
      text-align: center;
    }
    .button:hover {
      background-color: #3a40a0;
    }
    .footer {
      background-color: #f9f9f9;
      padding: 15px;
      text-align: center;
      font-size: 12px;
      color: #666;
    }
    @media only screen and (max-width: 480px) {
      body {
        padding: 10px;
      }
      .header h1 {
        font-size: 20px;
      }
      .content {
        padding: 15px;
      }
    }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="header">
      <h1>Knowledge Gap Guide</h1>
    </div>
    <div class="content">
      <p>Hello,</p>
      <p>Thank you for using Knowledge Gap Guide! To sign in to your account, please click the button below:</p>
      <a href="${url}" class="button">Sign in to Knowledge Gap Guide</a>
      <p>This link will expire in 15 minutes. If you didn't request this sign-in link, please ignore this email.</p>
      <p>If the button doesn't work, you can copy and paste the following URL into your browser:</p>
    </div>
    <div class="footer">
      <p>© ${new Date().getFullYear()} Axelby. All rights reserved.</p>
      <p>This is an automated message, please do not reply to this email.</p>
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
    }
    .email-container {
      border: 1px solid #e1e1e1;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 4px 8px rgba(0, 0, 0, 0.05);
    }
    .header {
      background-color: #4a51c3;
      color: white;
      padding: 20px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      font-size: 24px;
    }
    .content {
      padding: 25px;
      background-color: #ffffff;
    }
    .otp-code {
      background-color: #f8f9fa;
      border: 2px solid #4a51c3;
      border-radius: 8px;
      padding: 20px;
      text-align: center;
      margin: 20px 0;
      font-size: 32px;
      font-weight: bold;
      letter-spacing: 8px;
      color: #4a51c3;
      font-family: 'Courier New', monospace;
    }
    .footer {
      background-color: #f9f9f9;
      padding: 15px;
      text-align: center;
      font-size: 12px;
      color: #666;
    }
    .warning {
      background-color: #fff3cd;
      border: 1px solid #ffeaa7;
      border-radius: 4px;
      padding: 12px;
      margin: 15px 0;
      color: #856404;
    }
    @media only screen and (max-width: 480px) {
      body {
        padding: 10px;
      }
      .header h1 {
        font-size: 20px;
      }
      .content {
        padding: 15px;
      }
      .otp-code {
        font-size: 24px;
        letter-spacing: 4px;
      }
    }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="header">
      <h1>Knowledge Gap Guide</h1>
    </div>
    <div class="content">
      <p>Hello,</p>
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
