import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { sql } from "bun";
import { useEffect, useState } from "react";
import { getCookie } from "vinxi/http";
import Layout from "../../components/Layout";
import { loadUser, updateUserRole } from "../../lib/serverFns";
import { getUser } from "../../lib/utils";

const BoxIcon: React.FC<{ name: string }> = ({ name }) => {
	// @ts-ignore
	return <box-icon name={name} />;
};

export const loadAllUsers = createServerFn({ method: "GET" }).handler(
	async () => {
		const user = await getUser(getCookie("aitSession"));
		if (!user || user.role !== "admin")
			return new Response("Unauthorized", { status: 403 });
		const users =
			await sql`SELECT id, name, email, role FROM users ORDER BY name`;
		return users;
	},
);

export const Route = createFileRoute("/admin/users")({
	component: AdminUsersPage,
});

interface User {
	id: number;
	name: string;
	email: string;
	role: "student" | "admin";
}

function AdminUsersPage() {
	const navigate = useNavigate();
	const [editingUserId, setEditingUserId] = useState<number | null>(null);
	const [selectedRole, setSelectedRole] = useState<"student" | "admin">(
		"student",
	);

	const { data: userData } = useQuery({
		queryKey: ["user"],
		queryFn: loadUser,
	});

	const { data: users, refetch } = useQuery({
		queryKey: ["admin", "users"],
		queryFn: loadAllUsers,
	});

	const updateRoleMutation = useMutation({
		mutationFn: (data: { userId: number; role: "student" | "admin" }) =>
			updateUserRole({ data }),
		onSuccess: () => {
			setEditingUserId(null);
			refetch();
		},
	});

	useEffect(() => {
		if (userData?.user && userData.user.role !== "admin") {
			navigate({ to: "/" });
		}
	}, [userData, navigate]);

	const handleEditRole = (user: User) => {
		setEditingUserId(user.id);
		setSelectedRole(user.role);
	};

	const handleSubmitRole = (userId: number) => {
		const formData = new FormData();
		formData.append("userId", userId.toString());
		formData.append("role", selectedRole);
		updateRoleMutation.mutate({ userId, role: selectedRole });
	};

	if (!userData || !userData.user) {
		return (
			<Layout>
				<div className="max-w-4xl mx-auto py-8">
					<h1 className="text-2xl font-bold mb-6">Loading...</h1>
				</div>
			</Layout>
		);
	}

	if (userData.user.role !== "admin") {
		return null; // Will redirect due to useEffect
	}

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				<h1 className="text-2xl font-bold mb-6">User Management</h1>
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
														setSelectedRole(
															e.target.value as "student" | "admin",
														)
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
													onClick={() => setEditingUserId(null)}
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
			</div>
		</Layout>
	);
}
