# Manual Testing Guide: Title Purchase Flow

This guide covers testing the complete user journey from title discovery to purchase to completion.

## Prerequisites

### 1. Environment Setup

```bash
# Start the development server
bun run dev

# In a separate terminal, start Stripe webhook forwarding
stripe listen --forward-to localhost:7332/api/stripe-webhook
```

### 2. Stripe Test Mode

Ensure your `.env` has test mode Stripe keys:
```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_... (from stripe listen output)
```

### 3. Test Credit Card Numbers

| Card Number | Description |
|-------------|-------------|
| `4242 4242 4242 4242` | Successful payment |
| `4000 0000 0000 0002` | Card declined |
| `4000 0000 0000 9995` | Insufficient funds |

Use any future expiry date, any 3-digit CVC, and any billing address.

---

## Test Scenarios

### Scenario 1: Anonymous User Experience

**Goal:** Verify anonymous users can see titles and access Zone 1 only.

1. Open the app in an incognito/private browser window
2. Navigate to `/certifications`
3. Click on a title with zones
4. **Expected:** See title info and "Get started for free" card
5. Enter email and click "Start Learning"
6. **Expected:** Redirected to Zone 1 content
7. Complete Zone 1 ALU
8. Navigate back to title page
9. **Expected:** Zone 1 shows progress, Zones 2+ show lock icons

---

### Scenario 2: Logged-in User Without Purchase

**Goal:** Verify locked zones show paywall.

1. Log in with a test account (no purchases)
2. Navigate to `/certifications`
3. Click on a title
4. **Expected:**
   - Zone 1: Accessible (click navigates to zone)
   - Zones 2+: Show lock icon and "Purchase to unlock" text
5. Click on a locked zone (Zone 2+)
6. **Expected:** Paywall modal appears with:
   - Title name
   - Price (e.g., "$29.99")
   - "Get Started Now" button
   - Money-back guarantee messaging
7. Close paywall
8. Navigate to `/certification/{slug}/zone/{zone2-slug}` directly via URL
9. **Expected:** "This Zone is Locked" page with "Unlock Now" button

---

### Scenario 3: Title Purchase Flow

**Goal:** Complete a purchase and verify content unlocks.

1. Log in with a test account
2. Navigate to a title page
3. Click on a locked zone to open paywall
4. Click "Get Started Now"
5. **Expected:** Redirected to Stripe Checkout page
6. Complete payment with test card `4242 4242 4242 4242`
7. **Expected:**
   - Redirected to `/thank-you` page
   - Webhook received in terminal: `checkout.session.completed`
8. Navigate to the title page
9. **Expected:**
   - All zones now accessible (no lock icons)
   - Can click any zone and access content

**Database verification:**
```sql
SELECT * FROM title_purchases
WHERE user_id = 'your-user-id'
ORDER BY purchased_at DESC LIMIT 1;
```
Should show `status = 'complete'`.

---

### Scenario 4: Failed Payment

**Goal:** Verify failed payments don't unlock content.

1. Log in with a test account (no existing purchase for this title)
2. Navigate to a title, click locked zone, click "Get Started Now"
3. On Stripe Checkout, use card `4000 0000 0000 0002` (declined)
4. **Expected:** Stripe shows error message
5. Click back/cancel to return to app
6. **Expected:** Zones still locked

**Database verification:**
```sql
SELECT * FROM title_purchases
WHERE user_id = 'your-user-id'
ORDER BY purchased_at DESC LIMIT 1;
```
Should show `status = 'pending'` or `status = 'failed'`.

---

### Scenario 5: Admin User Access

**Goal:** Verify admins can access all content without purchase.

1. Log in as an admin user (`role = 'admin'` in database)
2. Navigate to any title
3. **Expected:** All zones accessible (no lock icons)
4. Click any zone
5. **Expected:** Full access to all ALUs

---

### Scenario 6: Todo Page with Locked Zones

**Goal:** Verify todo page handles locked zones correctly.

1. Log in as a non-admin user without purchase
2. Navigate to `/todo`
3. **Expected:**
   - Zone 1: Shows as "Up Next" or progress status
   - Zones 2+: Show lock icon and "Locked" badge
   - Clicking locked zone opens paywall
   - Stats only count unlocked zones
   - Zone count shows "X locked" if applicable

---

### Scenario 7: Complete an ALU

**Goal:** Verify ALU completion tracking works.

1. Log in and navigate to an unlocked zone
2. Click on an ALU to start
3. Read the scenario/lesson
4. Answer all quiz questions
5. **Expected:** ALU marked as complete
6. Navigate back to zone page
7. **Expected:** ALU shows checkmark/complete status
8. Navigate to title page
9. **Expected:** Zone progress updated (e.g., "1 of 5 ALUs completed")

---

### Scenario 8: Complete a Zone

**Goal:** Verify zone completion works.

1. Complete all ALUs in a zone
2. **Expected:**
   - Zone shows green "Complete" badge
   - Progress ring shows 100%
   - Checkmark icon displayed
3. Navigate to title page
4. **Expected:** Zone card shows complete status

---

### Scenario 9: Complete All Zones

**Goal:** Verify full title completion.

1. Complete all zones in a title
2. Navigate to title page
3. **Expected:**
   - "All Zones Complete!" message
   - All zone cards show complete status
   - Overall progress shows 100%

---

### Scenario 10: Purchase After Partial Progress

**Goal:** Verify purchase preserves existing progress.

1. Log in, complete Zone 1 (free)
2. Verify Zone 1 progress is saved
3. Purchase the title
4. **Expected:**
   - Zone 1 progress preserved
   - Zones 2+ now accessible
   - Can continue learning from Zone 2

---

## API/Database Verification

### Check User's Purchases
```sql
SELECT tp.*, t.name as title_name
FROM title_purchases tp
JOIN titles t ON t.id = tp.title_id
WHERE tp.user_id = 'user-id-here';
```

### Check Zone Access
```sql
-- User's completed ALU sessions
SELECT z.name as zone, a.name as alu, s.completed_at
FROM alu_sessions s
JOIN alus a ON a.id = s.alu_id
JOIN zones z ON z.id = a.zone_id
WHERE s.user_id = 'user-id-here'
ORDER BY z.num, a.num;
```

### Check Title Access Logic
```sql
-- Does user have access to zones 2+?
SELECT
  CASE
    WHEN u.role = 'admin' THEN 'admin access'
    WHEN tp.status = 'complete' THEN 'purchased'
    ELSE 'no access'
  END as access_reason
FROM users u
LEFT JOIN title_purchases tp ON tp.user_id = u.id
  AND tp.title_id = <title_id>
  AND tp.status = 'complete'
WHERE u.id = 'user-id-here';
```

---

## Webhook Testing

### Simulate Webhook Events

Using Stripe CLI:
```bash
# Successful payment
stripe trigger checkout.session.completed

# Failed payment
stripe trigger payment_intent.payment_failed
```

### Verify Webhook Processing

Check terminal output from `stripe listen` for:
- `checkout.session.completed` → should update purchase status to 'complete'
- `payment_intent.payment_failed` → should update purchase status to 'failed'

---

## Edge Cases to Test

1. **Refresh during checkout:** Start checkout, refresh page, complete payment. Verify purchase still works.

2. **Multiple browser tabs:** Open paywall in two tabs, complete purchase in one. Verify other tab shows unlocked content after refresh.

3. **Session expiry:** Start checkout, wait for session to expire, try again. Should create new checkout session.

4. **Concurrent purchases:** (Shouldn't happen with same user/title, but test that duplicate purchases are handled)

5. **Price changes:** Change title price in database, verify new checkouts use new price but existing purchases unaffected.

---

## Troubleshooting

### Webhook Not Receiving Events
- Ensure `stripe listen` is running
- Check webhook secret matches `.env`
- Verify endpoint URL is correct

### Purchase Not Unlocking Content
- Check `title_purchases` table for status
- Verify webhook was received (check server logs)
- Check user ID matches between session and purchase

### Zones Still Showing Locked After Purchase
- Hard refresh the page (Cmd+Shift+R / Ctrl+Shift+R)
- Clear React Query cache
- Verify purchase status is 'complete' in database

### Stripe Checkout Not Loading
- Check browser console for errors
- Verify Stripe keys are set correctly
- Check server logs for checkout session creation errors
