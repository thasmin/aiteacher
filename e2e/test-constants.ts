export const TEST_USERS = {
	regular: { id: "e2e-regular-user", email: "regular@test.com" },
	purchased: { id: "e2e-purchased-user", email: "purchased@test.com" },
	admin: { id: "e2e-admin-user", email: "admin@test.com" },
	partial: { id: "e2e-partial-user", email: "partial@test.com" },
};

export const TEST_TITLE = {
	id: 1,
	slug: "aws-certified-cloud-practitioner",
	name: "AWS Certified Cloud Practitioner",
	price: 2999,
};

export const TEST_ZONES = {
	zone1: { num: 1, slug: "cloud-fundamentals", name: "Cloud Fundamentals" },
	zone2: { num: 2, slug: "aws-core-services", name: "AWS Core Services" },
	zone3: {
		num: 3,
		slug: "security-compliance",
		name: "Security & Compliance",
	},
};

export const TEST_ALUS = {
	zone1: {
		alu1: { num: 1, slug: "what-is-cloud-computing" },
	},
	zone2: {
		alu1: { num: 1, slug: "ec2-fundamentals" },
		alu2: { num: 2, slug: "s3-storage" },
	},
	zone3: {
		alu1: { num: 1, slug: "iam-basics" },
	},
};
