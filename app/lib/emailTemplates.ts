export function generateMagicLinkEmail(url: string): string {
	return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI Teacher Sign-in</title>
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
      <h1>AI Teacher</h1>
    </div>
    <div class="content">
      <p>Hello,</p>
      <p>Thank you for using AI Teacher! To sign in to your account, please click the button below:</p>
      <a href="${url}" class="button">Sign in to AI Teacher</a>
      <p>This link will expire in 15 minutes. If you didn't request this sign-in link, please ignore this email.</p>
      <p>If the button doesn't work, you can copy and paste the following URL into your browser:</p>
    </div>
    <div class="footer">
      <p>© ${new Date().getFullYear()} AI Teacher. All rights reserved.</p>
      <p>This is an automated message, please do not reply to this email.</p>
    </div>
  </div>
</body>
</html>`;
}

export function generateMagicLinkEmailText(url: string): string {
	return `Click here to sign in to AI Teacher: ${url}.

This link will expire in 15 minutes. If you didn't request this sign-in link, please ignore this email.

© ${new Date().getFullYear()} AI Teacher. All rights reserved.
This is an automated message, please do not reply to this email.`;
}
