# Testing Purchases with Stripe
1. Install the Stripe CLI and run `stripe listen --forward-to localhost:7332/api/stripe-webhook`
2. Copy the webhook secret from the Stripe CLI output to STRIPE_WEBHOOK_SECRET in .env.local
3. Create a new user and purchase a title
4. Check that the status in the title_purchases table is 'complete'
5. If not, log into Stripe and find the checkout.session.completed webhook event and use `stripe events resend <event_id>` to resend the event
