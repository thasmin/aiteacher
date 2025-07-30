import { createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";

export const Route = createFileRoute("/tos")({
	component: RouteComponent,
});

function RouteComponent() {
	const siteUrl = process.env.WEBSITE_URL || "https://knowledgegap.guide";
	return (
		<Layout>
			<h1>Terms of Service for Knowledge Gap Guide</h1>
			<p>Effective Date: June 5, 2025</p>

			<h2>1. Acceptance of Terms</h2>
			<p>
				By accessing or using Knowledge Gap Guide (“Service”) provided by Axelby
				LLC, you agree to these Terms of Service (“Terms”). If you do not agree,
				do not use the Service.
			</p>

			<h2>2. Changes to Terms</h2>
			<p>
				We may modify these Terms at any time. We will post updates at
				<a href={`${siteUrl}/terms`}>/terms</a> and indicate the effective date.
				Continued use after changes indicates acceptance.
			</p>

			<h2>3. Eligibility</h2>
			<p>
				You must be at least 18 years old and reside in the United States or
				Canada. By registering, you represent and warrant that you meet these
				criteria.
			</p>

			<h2>4. Account Registration</h2>
			<ul>
				<li>
					You may register using your email/password or via Google/Facebook
					authentication.
				</li>
				<li>
					You are responsible for maintaining the confidentiality of your
					credentials and all activities on your account.
				</li>
			</ul>

			<h2>5. License and Use</h2>
			<p>
				We grant you a non-exclusive, non-transferable, revocable right to use
				the Service strictly in accordance with these Terms. You acquire no
				other rights or licenses.
			</p>

			<h2>6. Prohibited Conduct</h2>
			<p>You agree not to:</p>
			<ul>
				<li>Reverse engineer, decompile, or disassemble the Service.</li>
				<li>Use the Service to violate any law or third-party rights.</li>
				<li>Introduce malicious code or disrupt the Service.</li>
			</ul>

			<h2>7. Subscription Plans & Course Purchases</h2>
			<ul>
				<li>
					<strong>Subscriptions:</strong> Monthly fee paid by credit card via
					Stripe; automatically renews.
				</li>
				<li>
					<strong>Course Purchases:</strong> One-time, permanent access to
					specific course content.
				</li>
				<li>
					<strong>Cancellation:</strong> Cancel anytime; access continues until
					end of current billing cycle.
				</li>
				<li>
					<strong>Non-Payment:</strong> Account suspended immediately until
					payment is made.
				</li>
				<li>No refunds except as required by law or at our sole discretion.</li>
			</ul>

			<h2>8. Intellectual Property</h2>
			<p>
				All content, features, and functionality of the Service are owned by
				Axelby LLC or its licensors. You may not copy, modify, distribute, or
				create derivative works without our express written consent.
			</p>

			<h2>9. User-Generated Content</h2>
			<p>
				You retain ownership of any feedback or responses (“User Content”) you
				submit, but grant us a worldwide, perpetual, royalty-free license to
				use, reproduce, modify, and display it in connection with the Service.
			</p>

			<h2>10. Disclaimers</h2>
			<p>
				THE SERVICE IS PROVIDED “AS IS” AND “AS AVAILABLE,” WITHOUT WARRANTIES
				OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR
				A PARTICULAR PURPOSE, OR NON-INFRINGEMENT.
			</p>

			<h2>11. Limitation of Liability</h2>
			<p>
				TO THE MAXIMUM EXTENT PERMITTED BY LAW, AXELBY LLC SHALL NOT BE LIABLE
				FOR ANY INDIRECT, INCIDENTAL, SPECIAL, OR CONSEQUENTIAL DAMAGES ARISING
				OUT OF YOUR USE OF THE SERVICE. OUR AGGREGATE LIABILITY SHALL NOT EXCEED
				THE FEES YOU PAID IN THE SIX MONTHS PRIOR TO THE CLAIM.
			</p>

			<h2>12. Indemnification</h2>
			<p>
				You agree to indemnify, defend, and hold harmless Axelby LLC and its
				officers, directors, employees, and agents from any claims, liabilities,
				damages, losses, and expenses arising from your breach of these Terms or
				violation of any law or third-party rights.
			</p>

			<h2>13. Governing Law & Dispute Resolution</h2>
			<p>
				These Terms are governed by the laws of the State of Texas, U.S.A.,
				without regard to conflict-of-law principles. You agree to the exclusive
				jurisdiction of the state and federal courts in Travis County, Texas.
			</p>

			<h2>14. Notices</h2>
			<p>
				We may provide notices via email (to the address on file) or by posting
				on the Service. Notices to us should be sent to: Axelby LLC, [Address on
				File], or <a href="mailto:dan@axelby.com">dan@axelby.com</a>.
			</p>

			<h2>15. Open Source Components</h2>
			<p>
				The Service includes open source software components. A current list of
				these components, together with their licenses, can be found here:
				______________________________ (to be completed).
			</p>
		</Layout>
	);
}
