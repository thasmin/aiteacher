# Loops Transactional Email Templates

This document describes the transactional email templates that need to be created in your Loops account.

## Setup Instructions

1. Log in to your Loops account at https://app.loops.so
2. Navigate to **Transactional** emails section
3. Create each of the templates described below
4. Copy each template's ID and add it to your `.env.local` file

## Template 1: Magic Link Sign-in Email

**Purpose:** Send users a secure link to sign in to their account

**Environment Variable:** `LOOPS_MAGIC_LINK_TEMPLATE_ID`

**From Name:** Knowledge Gap Guide

**From Email:** hello@transactional.knowledgegap.guide

**Subject:** Your Knowledge Gap Guide Sign-in Link

### Data Variables

This template requires the following data variables:

| Variable Name | Type | Description | Example |
|--------------|------|-------------|---------|
| `magicLink` | string | The secure sign-in URL | `https://knowledgegap.guide/auth/verify?token=abc123...` |
| `currentYear` | number | Current year for copyright footer | `2025` |

### Email Content Guidelines

The email should include:
- A welcome message
- A prominent button/link using the `{{magicLink}}` variable
- Security notice: "This link will expire in 15 minutes"
- Fallback instructions to copy/paste the URL
- Footer with copyright year using `{{currentYear}}`

### Design Reference

See `src/lib/emailTemplates.ts` (`generateMagicLinkEmail` function) for the original HTML design:
- Primary color: `#71BBD1` (header background)
- Button color: `#91C7AD`
- Border radius: 24px for outer container
- Font: Segoe UI, sans-serif

---

## Template 2: OTP (One-Time Password) Email

**Purpose:** Send users a verification code to sign in

**Environment Variable:** `LOOPS_OTP_TEMPLATE_ID`

**From Name:** Knowledge Gap Guide

**From Email:** hello@transactional.knowledgegap.guide

**Subject:** Your Knowledge Gap Guide Sign-in Code

### Data Variables

| Variable Name | Type | Description | Example |
|--------------|------|-------------|---------|
| `otpCode` | string | The 6-digit verification code | `123456` |
| `currentYear` | number | Current year for copyright footer | `2025` |

### Email Content Guidelines

The email should include:
- A welcome message
- The OTP code prominently displayed using `{{otpCode}}` (large, monospace font recommended)
- Security warnings:
  - "This code will expire in 5 minutes"
  - "Never share this code with anyone"
- Footer with copyright year using `{{currentYear}}`

### Design Reference

See `src/lib/emailTemplates.ts` (`generateOtpEmail` function):
- OTP display: Large font (36px), monospace, with letter spacing
- OTP box: Green background (`#f0fdf4`) with green border (`#91C7AD`)
- Warning box: Yellow background (`#fef3c7`) with orange border (`#f59e0b`)

---

## Template 3: Feedback Email

**Purpose:** Send user feedback to the admin email

**Environment Variable:** `LOOPS_FEEDBACK_TEMPLATE_ID`

**From Name:** Knowledge Gap Guide Feedback

**From Email:** hello@transactional.knowledgegap.guide

**To:** dan@knowledgegap.guide *(hardcoded in the application)*

**Subject:** User Feedback from Knowledge Gap Guide

### Data Variables

| Variable Name | Type | Description | Example |
|--------------|------|-------------|---------|
| `feedbackMessage` | string | The user's feedback message | `Great app! But I found a bug...` |
| `userId` | string | The user's unique ID | `user_abc123xyz` |
| `userName` | string | The user's name | `John Doe` |
| `userEmail` | string | The user's email address | `john@example.com` |
| `ipAddress` | string | The user's IP address | `192.168.1.1` |
| `userAgent` | string | The user's browser/device info | `Mozilla/5.0...` |
| `timestamp` | string | ISO timestamp of when feedback was sent | `2025-01-18T10:30:00.000Z` |
| `currentYear` | number | Current year for copyright footer | `2025` |

### Email Content Guidelines

The email should include three main sections:

**1. Feedback Message Section**
- Display `{{feedbackMessage}}` in a highlighted box with `white-space: pre-wrap` to preserve formatting

**2. User Information Section**
- User ID: `{{userId}}`
- Name: `{{userName}}`
- Email: `{{userEmail}}`

**3. Technical Details Section**
- IP Address: `{{ipAddress}}`
- User Agent: `{{userAgent}}`
- Timestamp: `{{timestamp}}`

### Design Reference

See `src/trpc/feedback.ts` (lines 74-112 in the original code):
- Header: Blue background (`#71BBD1`)
- Feedback message box: Light gray background (`#f9fafb`)
- User info box: Light blue background (`#e0f2fe`)
- Technical details box: Light gray background (`#f3f4f6`)

---

## After Creating Templates

1. Copy each template ID from Loops
2. Update `.env.local` with the real IDs:
   ```env
   LOOPS_MAGIC_LINK_TEMPLATE_ID=clxxxxxxxxxxxxx
   LOOPS_OTP_TEMPLATE_ID=clxxxxxxxxxxxxx
   LOOPS_FEEDBACK_TEMPLATE_ID=clxxxxxxxxxxxxx
   ```
3. Test each email flow in your development environment

## Testing

You can test the emails locally by:
- Setting `NODE_ENV=development` (emails will be sent)
- Or checking logs when `NODE_ENV=test` (emails are skipped but logged)

## Notes

- All emails are sent from `hello@transactional.knowledgegap.guide`
- Make sure this sending domain is verified in your Loops account
- Email addresses are automatically lowercased before sending
- Error handling is built-in - email failures are logged to Bugsnag but won't crash the application
