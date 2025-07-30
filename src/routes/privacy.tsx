import { createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";

export const Route = createFileRoute("/privacy")({
	component: RouteComponent,
});

function RouteComponent() {
	const siteUrl = process.env.WEBSITE_URL || "https://knowledgegap.guide";
	return (
		<Layout>
			<h1>Privacy Policy for Knowledge Gap Guide</h1>
			<p>Last Updated: June 5, 2025</p>

			<h2>1. Introduction</h2>
			<p>
				Axelby LLC (“we,” “us,” “our”), a Texas limited liability company,
				operates Knowledge Gap Guide (the “Service”) at{" "}
				<a href={siteUrl}>{siteUrl}</a>. This Privacy Policy explains how we
				collect, use, disclose, and protect personal data when you access or use
				the Service in the United States and Canada.
			</p>

			<h2>2. Information We Collect</h2>
			<ul>
				<li>
					<strong>Registration Data:</strong> name, email address (direct signup
					or via Google/Facebook).
				</li>
				<li>
					<strong>Usage Data:</strong> logs of your interactions (pages viewed,
					features used, timestamps).
				</li>
				<li>
					<strong>Analytics Data:</strong> aggregated data for product
					improvement and marketing (via LogRocket, etc.).
				</li>
				<li>
					<strong>Billing Data:</strong> none collected directly; all payment
					info is processed by Stripe.
				</li>
				<li>
					<strong>Cookies and Tracking:</strong> strictly necessary cookies for
					authentication and session management.
				</li>
			</ul>

			<h2>3. How We Use Your Information</h2>
			<ul>
				<li>
					<strong>Authentication & Account Management:</strong> name, email.
				</li>
				<li>
					<strong>Service Improvement:</strong> usage and analytics data to
					refine AI teaching algorithms.
				</li>
				<li>
					<strong>Customer Support & Communication:</strong> via email.
				</li>
				<li>
					<strong>Marketing & Analytics:</strong> aggregate data to improve the
					Service and promotions.
				</li>
				<li>
					<strong>Legal Compliance & Security:</strong> encryption and access
					controls to protect your data.
				</li>
			</ul>

			<h2>4. Third-Party Processors</h2>
			<ul>
				<li>
					<strong>Hosting:</strong> Render (website), Neon (database).
				</li>
				<li>
					<strong>Analytics:</strong> LogRocket.
				</li>
				<li>
					<strong>Payments:</strong> Stripe.
				</li>
				<li>
					<strong>Email Delivery:</strong> TBD (transactional/promotional).
				</li>
			</ul>
			<p>
				All third parties process data on our behalf under appropriate
				confidentiality and security obligations.
			</p>

			<h2>5. Data Retention and Deletion</h2>
			<p>
				We retain your data as long as your account is active or as needed to
				provide the Service. You may delete your account and all associated data
				at any time via account settings. After deletion, we purge your data
				from our systems and instruct processors to delete residual copies per
				their policies.
			</p>

			<h2>6. Data Security</h2>
			<p>
				We employ industry-standard encryption in transit and at rest,
				role-based access controls, regular audits, and monitoring to safeguard
				your data.
			</p>

			<h2>7. International Transfers</h2>
			<p>
				Your data may be stored and processed in the U.S. By using the Service,
				you consent to transfer of your data to the U.S., which may have
				different data protection laws.
			</p>

			<h2>8. Your Rights</h2>
			<p>
				Depending on your jurisdiction, you may have rights to access, correct,
				delete, export, or restrict processing of your personal data. To
				exercise these rights, contact:
				<a href="mailto:dan@axelby.com">dan@axelby.com</a>
			</p>

			<h2>9. Changes to This Policy</h2>
			<p>
				We may update this Privacy Policy. We will post the revised version at{" "}
				<a href={`${siteUrl}/privacy`}>/privacy</a> with a new “Last Updated”
				date. Continued use after changes constitutes acceptance.
			</p>

			<h2>10. Contact</h2>
			<p>
				For privacy inquiries, please email
				<a href="mailto:dan@axelby.com">dan@axelby.com</a>.
			</p>
		</Layout>
	);
}
