import { createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";

export const Route = createFileRoute("/privacy")({
	component: RouteComponent,
});

function RouteComponent() {
	const siteUrl = process.env.WEBSITE_URL || "https://knowledgegap.guide";
	return (
		<Layout>
			<h1 className="text-xl mt-2">Privacy Policy for Knowledge Gap Guide</h1>

			<p>Last Updated: August 31, 2025</p>

			<h2 className="text-lg mt-2">1. Introduction</h2>

			<p>
				Axelby LLC ("we," "us," "our"), a Texas limited liability company,
				operates Knowledge Gap Guide (the "Service") at ${siteUrl}. This Privacy
				Policy outlines how we collect, use, and protect your personal
				information when you use our Service. This policy is written to comply
				with applicable laws, including the California Consumer Privacy Act
				(CCPA) as amended by the California Privacy Rights Act (CPRA).
			</p>

			<h2 className="text-lg mt-2">2. Information We Collect</h2>

			<p>
				In the past 12 months, we have collected the following categories of
				personal information:
			</p>

			<ul>
				<li>
					<strong>Identifiers:</strong> Your name and email address when you
					register for an account directly or through a third party like Google
					or Facebook.
				</li>
				<li>
					<strong>
						Internet or Other Electronic Network Activity Information:
					</strong>{" "}
					Information about how you interact with our website, such as your IP
					address, pages viewed, features used, and timestamps. This data is
					collected through session replay technology and analytics tools.
				</li>
				<li>
					<strong>Inferences Drawn from Personal Information:</strong> We use
					the data we collect to analyze your learning patterns and improve our
					AI teaching algorithms to better serve you.
				</li>
			</ul>

			<p>
				We do not directly collect or store any sensitive personal information
				(such as payment card data) or protected classifications. All payment
				information is securely processed by our third-party payment processor,
				Stripe.
			</p>

			<h2 className="text-lg mt-2">3. How We Use Your Information</h2>

			<p>
				We collect and use your personal information for the following business
				purposes:
			</p>

			<ul>
				<li>
					<strong>To provide and manage the Service:</strong> We use your
					Identifiers to create, authenticate, and manage your account.
				</li>
			</ul>

			<p>
				For product improvement and analytics: We use Internet or Other
				Electronic Network Activity Information to understand user behavior,
				refine our AI teaching algorithms, and improve the overall Service.
			</p>

			<p>
				For customer support and communication: We use your Identifiers to
				communicate with you about your account and respond to your support
				requests.
			</p>

			<p>
				For security and legal compliance: We use various data to monitor for
				and prevent fraudulent activity and to comply with legal obligations.
			</p>

			<h2 className="text-lg mt-2">4. Your California Privacy Rights</h2>

			<p>
				If you are a California resident, the CCPA grants you specific rights
				regarding your personal information. You have the right to:
			</p>

			<ul>
				<li>
					<strong>Right to Know:</strong> You can request to know what personal
					information we have collected about you, including the categories of
					information, the sources from which it was collected, the business
					purposes for collecting it, and the categories of third parties with
					whom it was shared.
				</li>
			</ul>

			<p>
				<strong>Right to Delete:</strong> You can request that we delete the
				personal information we have collected from you.
			</p>

			<p>
				<strong>Right to Correct:</strong> You can request that we correct
				inaccurate personal information we maintain about you.
			</p>

			<p>
				<strong>
					Right to Opt-Out of the "Sale" or "Sharing" of Personal Information:
				</strong>{" "}
				The CCPA gives you the right to opt out of the "sale" or "sharing" of
				your personal information. We do not sell your personal information.
				However, we do share your Internet or Other Electronic Network Activity
				Information with our analytics providers to serve you with cross-context
				behavioral advertising (e.g., personalized ads on other websites).
			</p>

			<h2 className="text-lg mt-2">How to Exercise Your Rights</h2>

			<p>You may exercise your rights by:</p>

			<ul>
				<li>
					Submitting a request through our dedicated Privacy Request Form at
					[Insert Link to Privacy Request Form].
				</li>
			</ul>

			<p>Emailing your request to dan@axelby.com.</p>

			<p>
				We will verify your identity before processing any request. We will not
				discriminate against you for exercising your CCPA rights.
			</p>

			<h2 className="text-lg mt-2">5. Data Retention</h2>

			<p>
				We retain each category of personal information for as long as it is
				reasonably necessary to fulfill the purposes for which it was collected.
				For example, we retain your Identifiers until you delete your account to
				provide you with the Service. We retain Internet or Other Electronic
				Network Activity Information for up to 12 months for analytics and
				security purposes.
			</p>

			<h2 className="text-lg mt-2">6. Third-Party Processors</h2>

			<p>
				We use the following third-party service providers who process data on
				our behalf under strict confidentiality and security obligations:
			</p>

			<ul>
				<li>
					<strong>Hosting:</strong> Render (website), Neon (database)
				</li>
				<li>
					<strong>Analytics:</strong> LogRocket (for session replay and
					analytics)
				</li>
			</ul>

			<p>
				<strong>Payments:</strong> Stripe
			</p>

			<p>
				<strong>Email Delivery:</strong> We have not yet selected a service for
				transactional and promotional emails.
			</p>

			<h2 className="text-lg mt-2">7. Data Security</h2>

			<p>
				We employ industry-standard security measures, including encryption of
				data in transit and at rest, regular security audits, and access
				controls to protect your information.
			</p>

			<h2 className="text-lg mt-2">8. International Transfers</h2>

			<p>
				Your data may be stored and processed in the United States, where our
				company is based. By using the Service, you consent to the transfer of
				your data to the U.S.
			</p>

			<h2 className="text-lg mt-2">9. Changes to This Policy</h2>

			<p>
				We may update this Privacy Policy from time to time. We will notify you
				of any changes by posting the new policy on this page with an updated
				"Last Updated" date. Your continued use of the Service after any changes
				constitutes acceptance of the new policy.
			</p>

			<h2 className="text-lg mt-2">10. Contact</h2>

			<p>
				If you have questions about this policy or our privacy practices, please
				contact us at{" "}
				<a href="mailto:dan@knowledgegap.guide">dan@knowledgegap.guide</a>.
			</p>
		</Layout>
	);
}
