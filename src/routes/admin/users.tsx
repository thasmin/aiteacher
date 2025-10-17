import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute("/admin/users")({
	component: AdminUsersPage,
	loader: async ({ context: { session, queryClient, trpc } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
		await queryClient.ensureQueryData(trpc.admin.loadAllUsers.queryOptions());
		return { session };
	},
});

interface User {
	id: string;
	name: string;
	email: string;
	role: "student" | "admin";
}

function AdminUsersPage() {
	const trpc = useTRPC();
	const [editingUserId, setEditingUserId] = useState("");
	const [selectedRole, setSelectedRole] = useState<"student" | "admin">(
		"student",
	);

	const { session } = Route.useLoaderData();
	const { data: users, refetch } = useQuery(
		trpc.admin.loadAllUsers.queryOptions(),
	);

	const updateRoleMutation = useMutation(
		trpc.admin.updateUserRole.mutationOptions({
			onSuccess: () => {
				setEditingUserId("");
				refetch();
			},
		}),
	);

	const handleEditRole = (user: User) => {
		setEditingUserId(user.id);
		setSelectedRole(user.role);
	};

	const handleSubmitRole = (userId: string) => {
		updateRoleMutation.mutate({ userId, role: selectedRole });
	};

	const cleanAnonymousMutation = useMutation(
		trpc.admin.cleanAnonymousUsers.mutationOptions(),
	);
	const handleCleanAnonymous = async () => {
		await cleanAnonymousMutation.mutateAsync();
		refetch();
	};

	const subscribeToMailchimpMutation = useMutation(
		trpc.admin.subscribeUserToMailchimp.mutationOptions({
			onSuccess: () => {
				refetch();
			},
		}),
	);
	const handleSubscribeToMailchimp = async (userId: string) => {
		await subscribeToMailchimpMutation.mutateAsync({ userId });
	};

	if (session?.role !== "admin") return null;

	return (
		<Layout>
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold mb-6">User Management</h1>
				<button
					type="button"
					className="rounded border p-1"
					onClick={handleCleanAnonymous}
				>
					Clean Anonymous
				</button>
			</div>
			<div className="bg-white rounded-lg shadow-sm p-6">
				<table className="w-full">
					<thead>
						<tr className="border-b">
							<th className="text-left p-2">Name</th>
							<th className="text-left p-2">Email</th>
							<th className="text-left p-2">Role</th>
							<th className="text-left p-2">Actions</th>
						</tr>
					</thead>
					<tbody>
						{users?.map((user: User) => (
							<tr key={user.id} className="border-b">
								<td className="p-2">{user.name}</td>
								<td className="p-2">{user.email}</td>
								<td className="p-2">
									{editingUserId === user.id ? (
										<div className="flex gap-2">
											<select
												value={selectedRole}
												onChange={(e) =>
													setSelectedRole(e.target.value as "student" | "admin")
												}
												className="border rounded p-1"
											>
												<option value="user">user</option>
												<option value="admin">admin</option>
											</select>
											<button
												type="button"
												className="border rounded p-1"
												onClick={() => handleSubmitRole(user.id)}
											>
												Ok
											</button>
											<button
												type="button"
												className="border rounded p-1"
												onClick={() => setEditingUserId("")}
											>
												Cancel
											</button>
										</div>
									) : (
										<div className="flex items-center gap-2">
											<div>{user.role}</div>
											<button
												type="button"
												className="border rounded p-1"
												onClick={() => setEditingUserId(user.id)}
											>
												Edit
											</button>
										</div>
									)}
								</td>
								<td className="p-2">
									<div className="flex gap-2">
										<Link
											to="/admin/users/$userId/progress"
											params={{ userId: user.id }}
											onClick={() => handleEditRole(user)}
											className="border px-3 py-1 rounded text-sm"
										>
											Progress
										</Link>
										<Link
											to="/admin/users/$userId/analytics"
											params={{ userId: user.id }}
											className="border px-3 py-1 rounded text-sm"
										>
											Analytics
										</Link>
										<button
											type="button"
											className="border px-3 py-1 rounded text-sm hover:bg-gray-100"
											onClick={() => handleSubscribeToMailchimp(user.id)}
											disabled={subscribeToMailchimpMutation.isPending}
										>
											{subscribeToMailchimpMutation.isPending
												? "Sending..."
												: "Send to Mailchimp"}
										</button>
									</div>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</Layout>
	);
}
