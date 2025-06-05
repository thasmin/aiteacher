import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

const BoxIcon: React.FC<{ name: string }> = ({ name }) => {
	// @ts-ignore
	return <box-icon name={name} />;
};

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
												className="leading-0 border rounded p-1"
												onClick={() => handleSubmitRole(user.id)}
											>
												<BoxIcon name="check" />
											</button>
											<button
												type="button"
												className="leading-0 border rounded p-1"
												onClick={() => setEditingUserId("")}
											>
												<BoxIcon name="x" />
											</button>
										</div>
									) : (
										<div className="flex items-center gap-2">
											<div>{user.role}</div>
											<button
												type="button"
												className="leading-0 border rounded p-1"
												onClick={() => setEditingUserId(user.id)}
											>
												<BoxIcon name="edit" />
											</button>
										</div>
									)}
								</td>
								<td className="p-2">
									<Link
										to="/admin/users/$userId/progress"
										params={{ userId: user.id }}
										onClick={() => handleEditRole(user)}
										className="border px-3 py-1 rounded text-sm"
									>
										Progress
									</Link>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</Layout>
	);
}
