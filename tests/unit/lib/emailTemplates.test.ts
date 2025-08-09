import { describe, expect, it } from "vitest";
import {
	generateMagicLinkEmail,
	generateMagicLinkEmailText,
	generateOtpEmail,
	generateOtpEmailText,
} from "../../../src/lib/emailTemplates";

describe("Email Templates", () => {
	describe("generateMagicLinkEmail", () => {
		it("should generate HTML email with provided URL", () => {
			const testUrl = "https://example.com/magic-link?token=abc123";
			const result = generateMagicLinkEmail(testUrl);

			expect(result).toContain("<!DOCTYPE html>");
			expect(result).toContain("<title>Knowledge Gap Guide Sign-in</title>");
			expect(result).toContain(`href="${testUrl}"`);
			expect(result).toContain("Sign in to Knowledge Gap Guide");
			expect(result).toContain("This link will expire in 15 minutes");
		});

		it("should include current year in footer", () => {
			const testUrl = "https://example.com/test";
			const currentYear = new Date().getFullYear();
			const result = generateMagicLinkEmail(testUrl);

			expect(result).toContain(`© ${currentYear} Axelby. All rights reserved.`);
		});

		it("should include proper styling and structure", () => {
			const testUrl = "https://example.com/test";
			const result = generateMagicLinkEmail(testUrl);

			expect(result).toContain("font-family: 'Segoe UI'");
			expect(result).toContain("background-color: #71BBD1");
			expect(result).toContain("border: 3px solid #71BBD1");
			expect(result).toContain("border-radius: 24px");
			expect(result).toContain('class="email-container"');
			expect(result).toContain('class="inner-container"');
			expect(result).toContain('class="header"');
			expect(result).toContain('class="content"');
			expect(result).toContain('class="footer"');
			expect(result).toContain('class="button"');
			expect(result).toContain('class="button-container"');
		});

		it("should include sage green button styling", () => {
			const testUrl = "https://example.com/test";
			const result = generateMagicLinkEmail(testUrl);

			expect(result).toContain("background-color: #91C7AD");
			expect(result).toContain("background-color: #7bb89a"); // hover color
			expect(result).toContain("border-radius: 25px");
			expect(result).toContain("font-weight: 600");
		});

		it("should include responsive design styles", () => {
			const testUrl = "https://example.com/test";
			const result = generateMagicLinkEmail(testUrl);

			expect(result).toContain("@media only screen and (max-width: 480px)");
		});

		it("should handle special characters in URL", () => {
			const testUrl =
				"https://example.com/magic-link?token=abc123&redirect=%2Fdashboard";
			const result = generateMagicLinkEmail(testUrl);

			expect(result).toContain(`href="${testUrl}"`);
		});
	});

	describe("generateMagicLinkEmailText", () => {
		it("should generate plain text email with provided URL", () => {
			const testUrl = "https://example.com/magic-link?token=abc123";
			const result = generateMagicLinkEmailText(testUrl);

			expect(result).toContain(
				`Click here to sign in to Knowledge Gap Guide: ${testUrl}`,
			);
			expect(result).toContain("This link will expire in 15 minutes");
			expect(result).toContain("please ignore this email");
		});

		it("should include current year in footer", () => {
			const testUrl = "https://example.com/test";
			const currentYear = new Date().getFullYear();
			const result = generateMagicLinkEmailText(testUrl);

			expect(result).toContain(`© ${currentYear} Axelby. All rights reserved.`);
		});

		it("should include automated message disclaimer", () => {
			const testUrl = "https://example.com/test";
			const result = generateMagicLinkEmailText(testUrl);

			expect(result).toContain(
				"This is an automated message, please do not reply to this email.",
			);
		});

		it("should handle special characters in URL", () => {
			const testUrl =
				"https://example.com/magic-link?token=abc123&redirect=%2Fdashboard";
			const result = generateMagicLinkEmailText(testUrl);

			expect(result).toContain(testUrl);
		});
	});

	describe("generateOtpEmail", () => {
		it("should generate HTML email with provided OTP", () => {
			const testOtp = "123456";
			const result = generateOtpEmail(testOtp);

			expect(result).toContain("<!DOCTYPE html>");
			expect(result).toContain(
				"<title>Knowledge Gap Guide Sign-in Code</title>",
			);
			expect(result).toContain(`<div class="otp-code">${testOtp}</div>`);
			expect(result).toContain("verification code");
		});

		it("should include current year in footer", () => {
			const testOtp = "123456";
			const currentYear = new Date().getFullYear();
			const result = generateOtpEmail(testOtp);

			expect(result).toContain(`© ${currentYear} Axelby. All rights reserved.`);
		});

		it("should include proper styling for OTP code", () => {
			const testOtp = "123456";
			const result = generateOtpEmail(testOtp);

			expect(result).toContain('class="otp-code"');
			expect(result).toContain("font-size: 36px");
			expect(result).toContain("letter-spacing: 8px");
			expect(result).toContain("font-family: 'Courier New', monospace");
			expect(result).toContain("color: #166534");
			expect(result).toContain("background-color: #f0fdf4");
			expect(result).toContain("border: 3px solid #91C7AD");
			expect(result).toContain("border-radius: 16px");
		});

		it("should include proper email container styling", () => {
			const testOtp = "123456";
			const result = generateOtpEmail(testOtp);

			expect(result).toContain("border: 3px solid #71BBD1");
			expect(result).toContain("border-radius: 24px");
			expect(result).toContain("background-color: #71BBD1");
			expect(result).toContain('class="inner-container"');
			expect(result).toContain("font-size: 28px");
		});

		it("should include security warnings", () => {
			const testOtp = "123456";
			const result = generateOtpEmail(testOtp);

			expect(result).toContain("This code will expire in 5 minutes");
			expect(result).toContain("never share this code with anyone");
			expect(result).toContain('class="warning"');
			expect(result).toContain("Important:");
		});

		it("should include responsive design styles", () => {
			const testOtp = "123456";
			const result = generateOtpEmail(testOtp);

			expect(result).toContain("@media only screen and (max-width: 480px)");
			expect(result).toContain("font-size: 28px");
			expect(result).toContain("letter-spacing: 4px");
			expect(result).toContain("padding: 20px 15px");
		});

		it("should handle different OTP formats", () => {
			const numericOtp = "123456";
			const alphanumericOtp = "A1B2C3";

			const numericResult = generateOtpEmail(numericOtp);
			const alphanumericResult = generateOtpEmail(alphanumericOtp);

			expect(numericResult).toContain(
				`<div class="otp-code">${numericOtp}</div>`,
			);
			expect(alphanumericResult).toContain(
				`<div class="otp-code">${alphanumericOtp}</div>`,
			);
		});
	});

	describe("generateOtpEmailText", () => {
		it("should generate plain text email with provided OTP", () => {
			const testOtp = "123456";
			const result = generateOtpEmailText(testOtp);

			expect(result).toContain(
				`Your Knowledge Gap Guide verification code is: ${testOtp}`,
			);
			expect(result).toContain("Enter this code on the sign-in page");
			expect(result).toContain("complete your authentication");
		});

		it("should include current year in footer", () => {
			const testOtp = "123456";
			const currentYear = new Date().getFullYear();
			const result = generateOtpEmailText(testOtp);

			expect(result).toContain(`© ${currentYear} Axelby. All rights reserved.`);
		});

		it("should include security warnings", () => {
			const testOtp = "123456";
			const result = generateOtpEmailText(testOtp);

			expect(result).toContain("This code will expire in 5 minutes");
			expect(result).toContain("never share this code with anyone");
			expect(result).toContain(
				"If you didn't request this code, please ignore this email",
			);
		});

		it("should include automated message disclaimer", () => {
			const testOtp = "123456";
			const result = generateOtpEmailText(testOtp);

			expect(result).toContain(
				"This is an automated message, please do not reply to this email.",
			);
		});

		it("should handle different OTP formats", () => {
			const numericOtp = "123456";
			const alphanumericOtp = "A1B2C3";

			const numericResult = generateOtpEmailText(numericOtp);
			const alphanumericResult = generateOtpEmailText(alphanumericOtp);

			expect(numericResult).toContain(
				`Your Knowledge Gap Guide verification code is: ${numericOtp}`,
			);
			expect(alphanumericResult).toContain(
				`Your Knowledge Gap Guide verification code is: ${alphanumericOtp}`,
			);
		});
	});

	describe("Date consistency", () => {
		it("should use the same year across all email templates", () => {
			const testUrl = "https://example.com/test";
			const testOtp = "123456";
			const currentYear = new Date().getFullYear();

			const magicLinkHtml = generateMagicLinkEmail(testUrl);
			const magicLinkText = generateMagicLinkEmailText(testUrl);
			const otpHtml = generateOtpEmail(testOtp);
			const otpText = generateOtpEmailText(testOtp);

			const expectedYear = `© ${currentYear} Axelby. All rights reserved.`;

			expect(magicLinkHtml).toContain(expectedYear);
			expect(magicLinkText).toContain(expectedYear);
			expect(otpHtml).toContain(expectedYear);
			expect(otpText).toContain(expectedYear);
		});
	});
});
