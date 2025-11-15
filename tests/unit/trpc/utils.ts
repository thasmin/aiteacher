export const mockSession = (session: any, user: any) => ({
	session: {
		id: session.id,
		userId: user.id,
		expiresAt: session.expires_at,
		token: session.token,
		createdAt: session.created_at,
		updatedAt: session.updated_at,
		ipAddress: session.ip_address,
		userAgent: session.user_agent,
	},
	user: {
		id: user.id,
		name: user.name,
		email: user.email,
		stripe_customer_id: user.stripeCustomerId,
		role: user.role,
		emailVerified: user.emailVerified,
		image: user.image,
		createdAt: user.createdAt,
		updatedAt: user.updatedAt,
		isAnonymous: user.isAnonymous,
	},
});
