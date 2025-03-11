import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { loadAllUsers, loadUser, updateUserRole } from "../../lib/serverFns";

export const Route = createFileRoute("/admin/users")({
	component: AdminUsersPage,
});

interface User {
	id: number;
	name: string;
	email: string;
	role: "user" | "admin";
}

function AdminUsersPage() {
	const navigate = useNavigate();
	const [editingUserId, setEditingUserId] = useState<number | null>(null);
	const [selectedRole, setSelectedRole] = useState<"user" | "admin">("user");

	const { data: userData } = useQuery({
		queryKey: ["user"],
		queryFn: loadUser,
	});

	const { data: users, refetch } = useQuery({
		queryKey: ["admin", "users"],
		queryFn: loadAllUsers,
	});

	const updateRoleMutation = useMutation({
		mutationFn: (data: { userId: number; role: "user" | "admin" }) =>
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
			<div className="max-w-4xl mx-auto py-8">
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
											<select
												value={selectedRole}
												onChange={(e) =>
													setSelectedRole(e.target.value as "user" | "admin")
												}
												className="border rounded p-1"
											>
												<option value="user">User</option>
												<option value="admin">Admin</option>
											</select>
										) : (
											<span
												className={
													user.role === "admin"
														? "text-blue-600 font-medium"
														: ""
												}
											>
												{user.role}
											</span>
										)}
									</td>
									<td className="p-2">
										{editingUserId === user.id ? (
											<div className="flex gap-2">
												<button
													type="button"
													onClick={() => handleSubmitRole(user.id)}
													className="bg-green-500 text-white px-3 py-1 rounded text-sm"
												>
													Save
												</button>
												<button
													type="button"
													onClick={() => setEditingUserId(null)}
													className="bg-gray-300 text-gray-700 px-3 py-1 rounded text-sm"
												>
													Cancel
												</button>
											</div>
										) : (
											<button
												type="button"
												onClick={() => handleEditRole(user)}
												className="bg-blue-500 text-white px-3 py-1 rounded text-sm"
											>
												Edit Role
											</button>
										)}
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
